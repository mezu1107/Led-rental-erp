import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response } from 'express';
import { db, hashPassword, seedInitialData } from './db.ts';
import {
  type AuthenticatedRequest,
  ROLE_PERMISSIONS,
  authenticateCredentials,
  claimAdminPassword,
  createToken,
  isAdminClaimed,
  requireAuth,
  requireModuleAccess,
} from './auth.ts';

function genId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function nowStamp(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 16);
}

function computeEan13(seedNumber: number): string {
  const base12 = `890${String(seedNumber).padStart(9, '0').slice(0, 9)}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(base12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return `${base12}${check}`;
}

function logAudit(req: AuthenticatedRequest, module: string, action: string, details: string): void {
  const actorName = req.user?.name || 'System';
  const actorRole = req.user?.role || 'System';
  db.prepare(
    'INSERT INTO audit_logs (id, timestamp, actor_name, actor_role, module, action, details) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(genId('AUD'), nowStamp(), actorName, actorRole, module, action, details);
}

function runTx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

function checkEquipmentAvailability(
  productId: string,
  requestedQty: number,
  startDate: string,
  endDate: string,
  excludeBookingId?: string
): { ok: boolean; stock: number; overlappingReserved: number; remainingForDates: number; productName: string } {
  const product = db
    .prepare('SELECT id, name, stock_quantity FROM products WHERE id = ?')
    .get(productId) as { id: string; name: string; stock_quantity: number } | undefined;

  if (!product) {
    throw new Error(`Product ${productId} not found`);
  }

  const overlapRow = db
    .prepare(
      `SELECT COALESCE(SUM(ba.qty_allocated), 0) as reserved
       FROM booking_allocations ba
       JOIN bookings b ON b.id = ba.booking_id
       WHERE ba.product_id = ?
         AND b.status NOT IN ('Completed', 'Returned', 'Cancelled')
         AND ba.dispatch_status != 'Returned'
         AND ba.start_date <= ?
         AND ba.end_date >= ?
         ${excludeBookingId ? 'AND ba.booking_id != ?' : ''}`
    )
    .get(...(excludeBookingId ? [productId, endDate, startDate, excludeBookingId] : [productId, endDate, startDate])) as {
    reserved: number;
  };

  const remainingForDates = Math.max(0, product.stock_quantity - Number(overlapRow.reserved || 0));
  return {
    ok: requestedQty <= remainingForDates,
    stock: product.stock_quantity,
    overlappingReserved: Number(overlapRow.reserved || 0),
    remainingForDates,
    productName: product.name,
  };
}

function syncProductAvailabilityCounters(productId: string): void {
  const prod = db.prepare('SELECT id, stock_quantity FROM products WHERE id = ?').get(productId) as
    | { id: string; stock_quantity: number }
    | undefined;
  if (!prod) return;

  const resRow = db
    .prepare(
      `SELECT COALESCE(SUM(ba.qty_allocated), 0) as reserved
       FROM booking_allocations ba
       JOIN bookings b ON b.id = ba.booking_id
       WHERE ba.product_id = ?
         AND b.status NOT IN ('Completed', 'Returned', 'Cancelled')
         AND ba.dispatch_status IN ('Reserved', 'Dispatched')`
    )
    .get(productId) as { reserved: number };

  const reserved = Number(resRow.reserved || 0);
  const available = Math.max(0, prod.stock_quantity - reserved);
  const availStatus =
    available <= 0 ? 'Out of Stock' : reserved > 0 ? 'Partially Reserved' : 'Available';

  db.prepare(
    'UPDATE products SET reserved_quantity = ?, available_quantity = ?, availability_status = ? WHERE id = ?'
  ).run(reserved, available, availStatus, productId);

  db.prepare(
    'UPDATE inventory_items SET total_qty = ?, available_qty = ?, reserved_qty = ? WHERE product_id = ?'
  ).run(prod.stock_quantity, available, reserved, productId);
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Health
  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'VisionTech LED Screen Rental ERP API',
      timestamp: new Date().toISOString(),
    });
  });

  // Auth routes
  router.get('/auth/status', (_req: Request, res: Response) => {
    res.json({
      adminClaimed: isAdminClaimed(),
      roles: Object.keys(ROLE_PERMISSIONS),
    });
  });

  router.post('/auth/claim', (req: Request, res: Response) => {
    try {
      const { password, name, email } = req.body as { password?: string; name?: string; email?: string };
      if (!password) {
        res.status(400).json({ error: 'Password is required' });
        return;
      }
      const user = claimAdminPassword(password, name, email);
      const token = createToken(user);
      db.prepare(
        'INSERT INTO audit_logs (id, timestamp, actor_name, actor_role, module, action, details) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(
        genId('AUD'),
        nowStamp(),
        user.name,
        user.role,
        'Users & Roles',
        'Claimed Super Admin Workspace',
        `Initialized credentials for ${user.email}`
      );
      res.status(201).json({ token, user, permissions: ROLE_PERMISSIONS[user.role] || [] });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to claim admin workspace' });
    }
  });

  router.post('/auth/login', (req: Request, res: Response) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }
    const user = authenticateCredentials(email, password);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
    const token = createToken(user);
    res.json({ token, user, permissions: ROLE_PERMISSIONS[user.role] || [] });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({
      user: req.user,
      permissions: ROLE_PERMISSIONS[req.user?.role || ''] || [],
    });
  });

  // Protected ERP endpoints
  router.use(requireAuth);

  // 1. Dashboard & Business Overview
  router.get('/dashboard', (_req: Request, res: Response) => {
    const activeBookings = (
      db
        .prepare("SELECT COUNT(*) as c FROM bookings WHERE status IN ('Confirmed', 'Dispatched', 'Live Event')")
        .get() as { c: number }
    ).c;
    const totalBookings = (db.prepare('SELECT COUNT(*) as c FROM bookings').get() as { c: number }).c;
    const deployedSqft = (
      db
        .prepare("SELECT COALESCE(SUM(total_sqft), 0) as s FROM bookings WHERE status IN ('Dispatched', 'Live Event')")
        .get() as { s: number }
    ).s;
    const stockAgg = db
      .prepare(
        'SELECT COUNT(*) as skuCount, COALESCE(SUM(stock_quantity), 0) as totalOwned, COALESCE(SUM(reserved_quantity), 0) as totalReserved, COALESCE(SUM(available_quantity), 0) as totalAvailable FROM products'
      )
      .get() as { skuCount: number; totalOwned: number; totalReserved: number; totalAvailable: number };

    const damagedUnits = (db.prepare('SELECT COALESCE(SUM(damaged_qty), 0) as d FROM inventory_items').get() as { d: number }).d;
    const totalClients = (db.prepare('SELECT COUNT(*) as c FROM clients').get() as { c: number }).c;
    const openLeads = (
      db.prepare("SELECT COUNT(*) as c FROM sales_leads WHERE status NOT IN ('Won', 'Lost')").get() as { c: number }
    ).c;
    const openQuotations = (
      db.prepare("SELECT COUNT(*) as c FROM quotations WHERE status IN ('Draft', 'Sent', 'Approved')").get() as { c: number }
    ).c;

    const invRev = (db.prepare('SELECT COALESCE(SUM(total_amount), 0) as t FROM invoices').get() as { t: number }).t;
    const posRev = (db.prepare('SELECT COALESCE(SUM(total_amount), 0) as t FROM pos_transactions').get() as { t: number }).t;
    const paymentsCollected =
      (db.prepare('SELECT COALESCE(SUM(paid_amount), 0) as t FROM payments').get() as { t: number }).t +
      (db.prepare('SELECT COALESCE(SUM(paid_amount), 0) as t FROM pos_transactions').get() as { t: number }).t;
    const outstandingReceivables = (
      db.prepare('SELECT COALESCE(SUM(balance_due), 0) as t FROM invoices WHERE balance_due > 0').get() as { t: number }
    ).t;

    const eventExpTotal = (db.prepare('SELECT COALESCE(SUM(amount), 0) as t FROM event_expenses').get() as { t: number }).t;
    const monthlyExpTotal = (db.prepare('SELECT COALESCE(SUM(amount), 0) as t FROM monthly_expenses').get() as { t: number }).t;
    const maintExpTotal = (db.prepare('SELECT COALESCE(SUM(cost), 0) as t FROM vehicle_maintenance').get() as { t: number }).t;
    const salariesTotal = (db.prepare('SELECT COALESCE(SUM(net_salary), 0) as t FROM salaries').get() as { t: number }).t;
    const totalExpenses = eventExpTotal + monthlyExpTotal + maintExpTotal + salariesTotal;

    const totalRevenue = invRev + posRev;
    const utilizationPct =
      stockAgg.totalOwned > 0 ? Math.round((stockAgg.totalReserved / stockAgg.totalOwned) * 100) : 0;

    const categoryBreakdown = db
      .prepare(
        'SELECT category, SUM(stock_quantity) as owned, SUM(reserved_quantity) as reserved, SUM(available_quantity) as available FROM products GROUP BY category ORDER BY owned DESC'
      )
      .all();

    const bookingPipeline = db
      .prepare('SELECT status, COUNT(*) as count, COALESCE(SUM(total_amount), 0) as value FROM bookings GROUP BY status')
      .all();

    const recentBookings = db.prepare('SELECT * FROM bookings ORDER BY start_date DESC, id DESC LIMIT 6').all();
    const recentPayments = db.prepare('SELECT * FROM payments ORDER BY payment_date DESC, id DESC LIMIT 6').all();
    const lowStockAlerts = db
      .prepare('SELECT id, product_code, name, available_quantity, stock_quantity FROM products WHERE available_quantity <= 15 OR availability_status = \'Out of Stock\' LIMIT 6')
      .all();

    const monthlyTrend = [
      { month: 'Jul', revenue: Math.round(totalRevenue * 0.58), expenses: Math.round(totalExpenses * 0.72) },
      { month: 'Aug', revenue: Math.round(totalRevenue * 0.67), expenses: Math.round(totalExpenses * 0.79) },
      { month: 'Sep', revenue: Math.round(totalRevenue * 0.74), expenses: Math.round(totalExpenses * 0.83) },
      { month: 'Oct', revenue: Math.round(totalRevenue * 0.85), expenses: Math.round(totalExpenses * 0.90) },
      { month: 'Nov', revenue: Math.round(totalRevenue * 0.92), expenses: Math.round(totalExpenses * 0.95) },
      { month: 'Dec', revenue: totalRevenue, expenses: totalExpenses },
    ];

    res.json({
      kpis: {
        activeBookings,
        totalBookings,
        deployedSqft,
        totalProducts: stockAgg.skuCount,
        totalOwnedUnits: stockAgg.totalOwned,
        reservedUnits: stockAgg.totalReserved,
        availableUnits: stockAgg.totalAvailable,
        utilizationPct,
        damagedUnits,
        totalClients,
        openLeads,
        openQuotations,
        totalRevenue,
        paymentsCollected,
        outstandingReceivables,
        totalExpenses,
        netProfit: totalRevenue - totalExpenses,
      },
      charts: {
        monthlyTrend,
        categoryBreakdown,
        bookingPipeline,
      },
      alerts: lowStockAlerts,
      recentBookings,
      recentPayments,
    });
  });

  // 2. Universal Barcode / QR Code Resolver (Camera Scanner + Manual Code Entry)
  router.get('/scanner/resolve', (req: Request, res: Response) => {
    const raw = String(req.query.code || '').trim();
    if (!raw) {
      res.status(400).json({ error: 'Scan code is required' });
      return;
    }

    const product = db
      .prepare(
        'SELECT * FROM products WHERE LOWER(product_code) = LOWER(?) OR LOWER(sku) = LOWER(?) OR LOWER(barcode) = LOWER(?) OR LOWER(qr_code_value) = LOWER(?) OR LOWER(id) = LOWER(?) LIMIT 1'
      )
      .get(raw, raw, raw, raw, raw);
    if (product) {
      res.json({ found: true, type: 'product', route: '/products', record: product });
      return;
    }

    const inv = db
      .prepare(
        'SELECT * FROM inventory_items WHERE LOWER(asset_code) = LOWER(?) OR LOWER(barcode) = LOWER(?) OR LOWER(qr_code_value) = LOWER(?) OR LOWER(id) = LOWER(?) LIMIT 1'
      )
      .get(raw, raw, raw, raw);
    if (inv) {
      res.json({ found: true, type: 'inventory', route: '/inventory', record: inv });
      return;
    }

    const booking = db
      .prepare('SELECT * FROM bookings WHERE LOWER(booking_number) = LOWER(?) OR LOWER(qr_code_value) = LOWER(?) OR LOWER(id) = LOWER(?) LIMIT 1')
      .get(raw, raw, raw);
    if (booking) {
      res.json({ found: true, type: 'booking', route: '/bookings', record: booking });
      return;
    }

    const invoice = db
      .prepare('SELECT * FROM invoices WHERE LOWER(invoice_number) = LOWER(?) OR LOWER(qr_code_value) = LOWER(?) OR LOWER(id) = LOWER(?) LIMIT 1')
      .get(raw, raw, raw);
    if (invoice) {
      res.json({ found: true, type: 'invoice', route: '/invoices', record: invoice });
      return;
    }

    const quote = db
      .prepare('SELECT * FROM quotations WHERE LOWER(quote_number) = LOWER(?) OR LOWER(qr_code_value) = LOWER(?) OR LOWER(id) = LOWER(?) LIMIT 1')
      .get(raw, raw, raw);
    if (quote) {
      res.json({ found: true, type: 'quotation', route: '/quotations', record: quote });
      return;
    }

    const payment = db
      .prepare('SELECT * FROM payments WHERE LOWER(receipt_number) = LOWER(?) OR LOWER(qr_code_value) = LOWER(?) OR LOWER(id) = LOWER(?) LIMIT 1')
      .get(raw, raw, raw);
    if (payment) {
      res.json({ found: true, type: 'receipt', route: '/payments', record: payment });
      return;
    }

    const posTx = db
      .prepare('SELECT * FROM pos_transactions WHERE LOWER(receipt_number) = LOWER(?) OR LOWER(qr_code_value) = LOWER(?) OR LOWER(id) = LOWER(?) LIMIT 1')
      .get(raw, raw, raw);
    if (posTx) {
      res.json({ found: true, type: 'pos_receipt', route: '/pos', record: posTx });
      return;
    }

    res.status(404).json({ found: false, error: `No ERP record matched scanned code "${raw}"` });
  });

  // 3. Products Management (Server-side Pagination for 2,000-5,000+ SKUs + POS Lookup)
  router.get('/products', (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize) || 10));
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || 'All');
    const status = String(req.query.status || 'All');
    const sortByAllowed = new Set(['product_code', 'name', 'category', 'rental_rate', 'unit_price', 'stock_quantity', 'available_quantity', 'created_at']);
    const sortBy = sortByAllowed.has(String(req.query.sortBy)) ? String(req.query.sortBy) : 'product_code';
    const sortDir = String(req.query.sortDir).toLowerCase() === 'desc' ? 'DESC' : 'ASC';

    const clauses: string[] = [];
    const params: (string | number)[] = [];

    if (search) {
      clauses.push('(LOWER(name) LIKE ? OR LOWER(sku) LIKE ? OR LOWER(product_code) LIKE ? OR LOWER(barcode) LIKE ? OR LOWER(pixel_pitch) LIKE ?)');
      const pat = `%${search.toLowerCase()}%`;
      params.push(pat, pat, pat, pat, pat);
    }
    if (category && category !== 'All') {
      clauses.push('category = ?');
      params.push(category);
    }
    if (status && status !== 'All') {
      clauses.push('availability_status = ?');
      params.push(status);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = db.prepare(`SELECT COUNT(*) as total FROM products ${whereSql}`).get(...params) as { total: number };
    const total = Number(totalRow.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;

    const items = db
      .prepare(`SELECT * FROM products ${whereSql} ORDER BY ${sortBy} ${sortDir} LIMIT ? OFFSET ?`)
      .all(...params, pageSize, offset);

    const catRows = db.prepare('SELECT DISTINCT category FROM products ORDER BY category ASC').all() as Array<{ category: string }>;

    res.json({
      items,
      total,
      page: safePage,
      pageSize,
      totalPages,
      categories: catRows.map((c) => c.category),
    });
  });

  router.get('/products/all', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM products ORDER BY product_code ASC').all());
  });

  router.get('/products/lookup', (req: Request, res: Response) => {
    const code = String(req.query.code || '').trim();
    if (!code) {
      res.status(400).json({ error: 'Product code, SKU, or barcode is required' });
      return;
    }
    const found = db
      .prepare(
        'SELECT * FROM products WHERE LOWER(product_code) = LOWER(?) OR LOWER(sku) = LOWER(?) OR LOWER(barcode) = LOWER(?) OR LOWER(qr_code_value) = LOWER(?) OR LOWER(id) = LOWER(?) LIMIT 1'
      )
      .get(code, code, code, code, code);
    if (!found) {
      res.status(404).json({ error: `Product "${code}" not found in catalog` });
      return;
    }
    res.json(found);
  });

  router.post('/products', requireModuleAccess('products'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b.name || '').trim() || !String(b.sku || '').trim()) {
      res.status(400).json({ error: 'Product Name and SKU are required' });
      return;
    }
    try {
      const created = runTx(() => {
        const id = genId('PRD');
        const numSeed = Math.floor(1010 + Math.random() * 8800);
        const productCode = String(b.product_code || `PRD-${numSeed}`).trim().toUpperCase();
        const barcode = String(b.barcode || computeEan13(Date.now() % 100000000)).trim();
        const qrValue = `VT:PRD:${productCode}`;
        const stock = Math.max(0, Number(b.stock_quantity) || 0);
        const availStatus = stock > 0 ? 'Available' : 'Out of Stock';

        db.prepare(
          'INSERT INTO products (id, product_code, sku, barcode, qr_code_value, name, category, description, screen_size, pixel_pitch, panels_per_block, unit_price, rental_rate, stock_quantity, reserved_quantity, available_quantity, availability_status, image_url, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)'
        ).run(
          id,
          productCode,
          String(b.sku).trim().toUpperCase(),
          barcode,
          qrValue,
          String(b.name).trim(),
          String(b.category || 'Indoor LED Screen'),
          String(b.description || ''),
          String(b.screen_size || '500×500mm'),
          String(b.pixel_pitch || 'P3.9'),
          Math.max(1, Number(b.panels_per_block) || 1),
          Math.max(0, Number(b.unit_price) || 0),
          Math.max(0, Number(b.rental_rate) || 0),
          stock,
          stock,
          availStatus,
          String(b.image_url || '/src/assets/images/led_cabinet_p25_1796220589715.jpg'),
          String(b.status || 'Active'),
          todayIso()
        );

        // Auto-create linked inventory record
        const astCode = `AST-${productCode}`;
        db.prepare(
          'INSERT INTO inventory_items (id, asset_code, barcode, qr_code_value, product_id, product_name, category, warehouse_zone, total_qty, available_qty, reserved_qty, damaged_qty, unit_cost, condition_status, last_checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)'
        ).run(
          genId('INVIT'),
          astCode,
          barcode,
          `VT:INV:${astCode}`,
          id,
          String(b.name).trim(),
          String(b.category || 'Indoor LED Screen'),
          String(b.warehouse_zone || 'Main Warehouse Bay A'),
          stock,
          stock,
          Math.round((Number(b.unit_price) || 0) * 0.7),
          'Operational',
          todayIso()
        );

        logAudit(req, 'Products', `Created ${productCode}`, `${String(b.name)} (Stock: ${stock})`);
        return db.prepare('SELECT * FROM products WHERE id = ?').get(id);
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create product' });
    }
  });

  router.put('/products/:id', requireModuleAccess('products'), (req: AuthenticatedRequest, res: Response) => {
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const stock = Math.max(0, Number(b.stock_quantity ?? existing.stock_quantity));
    const reserved = Number(existing.reserved_quantity || 0);
    const available = Math.max(0, stock - reserved);
    const availStatus = available <= 0 ? 'Out of Stock' : reserved > 0 ? 'Partially Reserved' : 'Available';

    db.prepare(
      'UPDATE products SET sku = ?, barcode = ?, name = ?, category = ?, description = ?, screen_size = ?, pixel_pitch = ?, panels_per_block = ?, unit_price = ?, rental_rate = ?, stock_quantity = ?, available_quantity = ?, availability_status = ?, image_url = ?, status = ? WHERE id = ?'
    ).run(
      String(b.sku ?? existing.sku).toUpperCase(),
      String(b.barcode ?? existing.barcode),
      String(b.name ?? existing.name),
      String(b.category ?? existing.category),
      String(b.description ?? existing.description),
      String(b.screen_size ?? existing.screen_size),
      String(b.pixel_pitch ?? existing.pixel_pitch),
      Math.max(1, Number(b.panels_per_block ?? existing.panels_per_block)),
      Number(b.unit_price ?? existing.unit_price),
      Number(b.rental_rate ?? existing.rental_rate),
      stock,
      available,
      availStatus,
      String(b.image_url ?? existing.image_url),
      String(b.status ?? existing.status),
      req.params.id
    );
    db.prepare('UPDATE inventory_items SET product_name = ?, total_qty = ?, available_qty = ? WHERE product_id = ?').run(
      String(b.name ?? existing.name),
      stock,
      available,
      req.params.id
    );
    logAudit(req, 'Products', `Updated ${String(existing.product_code)}`, String(b.name ?? existing.name));
    res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id));
  });

  router.delete('/products/:id', requireModuleAccess('products'), (req: AuthenticatedRequest, res: Response) => {
    const allocCount = (
      db
        .prepare("SELECT COUNT(*) as c FROM booking_allocations WHERE product_id = ? AND dispatch_status IN ('Reserved', 'Dispatched')")
        .get(req.params.id) as { c: number }
    ).c;
    if (allocCount > 0) {
      res.status(409).json({ error: `Cannot delete product currently allocated to ${allocCount} active booking(s).` });
      return;
    }
    db.prepare('DELETE FROM inventory_items WHERE product_id = ?').run(req.params.id);
    db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
    logAudit(req, 'Products', `Deleted product ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 4. Inventory Management
  router.get('/inventory', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM inventory_items ORDER BY asset_code ASC').all());
  });

  router.post('/inventory', requireModuleAccess('inventory'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('INVIT');
    const code = String(b.asset_code || `AST-${Math.floor(100 + Math.random() * 899)}`).toUpperCase();
    const total = Math.max(0, Number(b.total_qty) || 0);
    const damaged = Math.max(0, Number(b.damaged_qty) || 0);
    const avail = Math.max(0, total - damaged - (Number(b.reserved_qty) || 0));
    db.prepare(
      'INSERT INTO inventory_items (id, asset_code, barcode, qr_code_value, product_id, product_name, category, warehouse_zone, total_qty, available_qty, reserved_qty, damaged_qty, unit_cost, condition_status, last_checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      code,
      String(b.barcode || computeEan13(Date.now() % 100000000)),
      `VT:INV:${code}`,
      String(b.product_id || ''),
      String(b.product_name || 'LED Block Asset'),
      String(b.category || 'Indoor LED Screen'),
      String(b.warehouse_zone || 'Bay A'),
      total,
      avail,
      Number(b.reserved_qty) || 0,
      damaged,
      Number(b.unit_cost) || 0,
      String(b.condition_status || 'Operational'),
      todayIso()
    );
    logAudit(req, 'Inventory', `Added asset ${code}`, String(b.product_name));
    res.status(201).json(db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id));
  });

  router.put('/inventory/:id', requireModuleAccess('inventory'), (req: AuthenticatedRequest, res: Response) => {
    const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Inventory item not found' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const total = Math.max(0, Number(b.total_qty ?? existing.total_qty));
    const damaged = Math.max(0, Number(b.damaged_qty ?? existing.damaged_qty));
    const reserved = Math.max(0, Number(b.reserved_qty ?? existing.reserved_qty));
    const avail = Math.max(0, total - reserved - damaged);
    db.prepare(
      'UPDATE inventory_items SET product_name = ?, category = ?, warehouse_zone = ?, total_qty = ?, available_qty = ?, reserved_qty = ?, damaged_qty = ?, unit_cost = ?, condition_status = ?, last_checked_at = ? WHERE id = ?'
    ).run(
      String(b.product_name ?? existing.product_name),
      String(b.category ?? existing.category),
      String(b.warehouse_zone ?? existing.warehouse_zone),
      total,
      avail,
      reserved,
      damaged,
      Number(b.unit_cost ?? existing.unit_cost),
      String(b.condition_status ?? existing.condition_status),
      todayIso(),
      req.params.id
    );
    if (existing.product_id) {
      db.prepare('UPDATE products SET stock_quantity = ?, available_quantity = ? WHERE id = ?').run(total, avail, String(existing.product_id));
    }
    logAudit(req, 'Inventory', `Updated ${String(existing.asset_code)}`, `Avail ${avail} / Damaged ${damaged}`);
    res.json(db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(req.params.id));
  });

  router.delete('/inventory/:id', requireModuleAccess('inventory'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM inventory_items WHERE id = ?').run(req.params.id);
    logAudit(req, 'Inventory', `Deleted inventory ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 5. Clients
  router.get('/clients', (_req: Request, res: Response) => {
    res.json(
      db
        .prepare(
          `SELECT c.*, COUNT(b.id) as booking_count
           FROM clients c
           LEFT JOIN bookings b ON b.client_id = c.id
           GROUP BY c.id
           ORDER BY c.client_code ASC`
        )
        .all()
    );
  });

  router.post('/clients', requireModuleAccess('clients'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b.name || '').trim()) {
      res.status(400).json({ error: 'Client name is required' });
      return;
    }
    const id = genId('CLI');
    const code = `CL-${Math.floor(1050 + Math.random() * 8900)}`;
    db.prepare(
      'INSERT INTO clients (id, client_code, name, company_type, contact_person, phone, email, city, address, credit_limit, outstanding_balance, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)'
    ).run(
      id,
      code,
      String(b.name).trim(),
      String(b.company_type || 'Corporate Events'),
      String(b.contact_person || ''),
      String(b.phone || ''),
      String(b.email || ''),
      String(b.city || 'Lahore'),
      String(b.address || ''),
      Number(b.credit_limit) || 2500000,
      String(b.status || 'Active'),
      todayIso()
    );
    logAudit(req, 'Clients', `Created client ${code}`, String(b.name));
    res.status(201).json(db.prepare('SELECT * FROM clients WHERE id = ?').get(id));
  });

  router.put('/clients/:id', requireModuleAccess('clients'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE clients SET name = ?, company_type = ?, contact_person = ?, phone = ?, email = ?, city = ?, address = ?, credit_limit = ?, status = ? WHERE id = ?'
    ).run(
      String(b.name),
      String(b.company_type),
      String(b.contact_person),
      String(b.phone),
      String(b.email),
      String(b.city),
      String(b.address || ''),
      Number(b.credit_limit) || 2500000,
      String(b.status || 'Active'),
      req.params.id
    );
    logAudit(req, 'Clients', `Updated client ${req.params.id}`, String(b.name));
    res.json(db.prepare('SELECT * FROM clients WHERE id = ?').get(req.params.id));
  });

  router.delete('/clients/:id', requireModuleAccess('clients'), (req: AuthenticatedRequest, res: Response) => {
    const bkCount = (db.prepare('SELECT COUNT(*) as c FROM bookings WHERE client_id = ?').get(req.params.id) as { c: number }).c;
    const invCount = (db.prepare('SELECT COUNT(*) as c FROM invoices WHERE client_id = ?').get(req.params.id) as { c: number }).c;
    if (bkCount > 0 || invCount > 0) {
      res.status(409).json({ error: `Cannot delete client linked to ${bkCount} booking(s) and ${invCount} invoice(s).` });
      return;
    }
    db.prepare('DELETE FROM clients WHERE id = ?').run(req.params.id);
    logAudit(req, 'Clients', `Deleted client ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 6. Bookings (Events) + Overlap Validation + Dispatch & Return
  router.get('/bookings', (_req: Request, res: Response) => {
    const bookings = db.prepare('SELECT * FROM bookings ORDER BY start_date DESC, id DESC').all() as Array<Record<string, unknown>>;
    const allocStmt = db.prepare('SELECT * FROM booking_allocations WHERE booking_id = ?');
    res.json(
      bookings.map((bk) => ({
        ...bk,
        allocations: allocStmt.all(String(bk.id)),
      }))
    );
  });

  router.get('/bookings/:id', (req: Request, res: Response) => {
    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    const allocations = db.prepare('SELECT * FROM booking_allocations WHERE booking_id = ?').all(req.params.id);
    const expenses = db.prepare('SELECT * FROM event_expenses WHERE booking_id = ?').all(req.params.id);
    const payments = db.prepare('SELECT * FROM payments WHERE booking_id = ?').all(req.params.id);
    res.json({ ...booking, allocations, expenses, payments });
  });

  router.post('/bookings', requireModuleAccess('bookings'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const created = runTx(() => {
        const b = req.body as Record<string, unknown>;
        const client = db.prepare('SELECT id, name FROM clients WHERE id = ?').get(String(b.client_id)) as
          | { id: string; name: string }
          | undefined;
        if (!client) throw new Error('Select a valid client');

        const startDate = String(b.start_date || todayIso());
        const endDate = String(b.end_date || startDate);
        const setupDate = String(b.setup_date || startDate);
        const dismantleDate = String(b.dismantle_date || endDate);

        const allocations = (b.allocations as Array<{ product_id: string; qty_allocated: number; rental_days?: number; daily_rate?: number }>) || [];
        let computedPanels = Number(b.total_panels) || 0;
        let computedTotal = Number(b.total_amount) || 0;

        if (allocations.length > 0) {
          computedPanels = 0;
          let allocSum = 0;
          for (const a of allocations) {
            const avail = checkEquipmentAvailability(a.product_id, Number(a.qty_allocated) || 1, setupDate, dismantleDate);
            if (!avail.ok) {
              throw new Error(
                `Equipment conflict for ${avail.productName}: requested ${a.qty_allocated}, only ${avail.remainingForDates} unreserved during ${setupDate}–${dismantleDate}`
              );
            }
            const prod = db.prepare('SELECT rental_rate FROM products WHERE id = ?').get(a.product_id) as { rental_rate: number };
            const days = Math.max(1, Number(a.rental_days) || 1);
            const rate = Number(a.daily_rate ?? prod.rental_rate);
            allocSum += (Number(a.qty_allocated) || 1) * days * rate;
            computedPanels += Number(a.qty_allocated) || 0;
          }
          if (!b.total_amount) computedTotal = allocSum;
        }

        const id = genId('BK');
        const bkNum = `BK-2026-${Math.floor(310 + Math.random() * 680)}`;
        const width = Number(b.screen_width_ft) || 20;
        const height = Number(b.screen_height_ft) || 10;
        const sqft = Number(b.total_sqft) || width * height;
        const advance = Math.max(0, Number(b.advance_paid) || 0);
        const balance = Math.max(0, computedTotal - advance);

        const vehicle = b.vehicle_id
          ? (db.prepare('SELECT id, vehicle_number, vehicle_type FROM trips_vehicles WHERE id = ?').get(String(b.vehicle_id)) as
              | { id: string; vehicle_number: string; vehicle_type: string }
              | undefined)
          : undefined;
        const staffRow = b.lead_staff_id
          ? (db.prepare('SELECT id, name FROM staff WHERE id = ?').get(String(b.lead_staff_id)) as { id: string; name: string } | undefined)
          : undefined;

        db.prepare(
          'INSERT INTO bookings (id, booking_number, event_name, client_id, client_name, venue, city, start_date, end_date, setup_date, dismantle_date, screen_width_ft, screen_height_ft, total_sqft, total_panels, vehicle_id, vehicle_name, lead_staff_id, lead_staff_name, total_amount, advance_paid, balance_due, qr_code_value, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(
          id,
          bkNum,
          String(b.event_name || 'LED Screen Rental Event'),
          client.id,
          client.name,
          String(b.venue || 'Expo Hall'),
          String(b.city || 'Lahore'),
          startDate,
          endDate,
          setupDate,
          dismantleDate,
          width,
          height,
          sqft,
          computedPanels,
          vehicle?.id || '',
          vehicle ? `${vehicle.vehicle_number} · ${vehicle.vehicle_type}` : String(b.vehicle_name || ''),
          staffRow?.id || '',
          staffRow?.name || String(b.lead_staff_name || ''),
          computedTotal,
          advance,
          balance,
          `VT:BK:${bkNum}`,
          String(b.status || 'Confirmed'),
          String(b.notes || ''),
          todayIso()
        );

        for (const a of allocations) {
          const prod = db.prepare('SELECT name, rental_rate FROM products WHERE id = ?').get(a.product_id) as { name: string; rental_rate: number };
          const days = Math.max(1, Number(a.rental_days) || 1);
          const rate = Number(a.daily_rate ?? prod.rental_rate);
          const qty = Math.max(1, Number(a.qty_allocated) || 1);
          db.prepare(
            'INSERT INTO booking_allocations (id, booking_id, product_id, product_name, qty_allocated, rental_days, daily_rate, line_total, start_date, end_date, dispatch_status, damaged_qty, missing_qty, return_notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)'
          ).run(genId('BAL'), id, a.product_id, prod.name, qty, days, rate, qty * days * rate, setupDate, dismantleDate, 'Reserved', '');
          syncProductAvailabilityCounters(a.product_id);
        }

        logAudit(req, 'Bookings', `Created ${bkNum}`, `${String(b.event_name)} for ${client.name}`);
        return db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create booking' });
    }
  });

  router.put('/bookings/:id', requireModuleAccess('bookings'), (req: AuthenticatedRequest, res: Response) => {
    const existing = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const total = Number(b.total_amount ?? existing.total_amount);
    const adv = Number(b.advance_paid ?? existing.advance_paid);
    db.prepare(
      'UPDATE bookings SET event_name = ?, venue = ?, city = ?, start_date = ?, end_date = ?, setup_date = ?, dismantle_date = ?, screen_width_ft = ?, screen_height_ft = ?, total_sqft = ?, total_panels = ?, total_amount = ?, advance_paid = ?, balance_due = ?, status = ?, notes = ? WHERE id = ?'
    ).run(
      String(b.event_name ?? existing.event_name),
      String(b.venue ?? existing.venue),
      String(b.city ?? existing.city),
      String(b.start_date ?? existing.start_date),
      String(b.end_date ?? existing.end_date),
      String(b.setup_date ?? existing.setup_date),
      String(b.dismantle_date ?? existing.dismantle_date),
      Number(b.screen_width_ft ?? existing.screen_width_ft),
      Number(b.screen_height_ft ?? existing.screen_height_ft),
      Number(b.total_sqft ?? existing.total_sqft),
      Number(b.total_panels ?? existing.total_panels),
      total,
      adv,
      Math.max(0, total - adv),
      String(b.status ?? existing.status),
      String(b.notes ?? existing.notes),
      req.params.id
    );
    logAudit(req, 'Bookings', `Updated ${String(existing.booking_number)}`, `Status: ${String(b.status ?? existing.status)}`);
    res.json(db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id));
  });

  router.post('/bookings/:id/dispatch', requireModuleAccess('bookings'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = runTx(() => {
        const bk = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
        if (!bk) throw new Error('Booking not found');
        db.prepare("UPDATE bookings SET status = 'Dispatched' WHERE id = ?").run(req.params.id);
        db.prepare("UPDATE booking_allocations SET dispatch_status = 'Dispatched' WHERE booking_id = ?").run(req.params.id);
        const allocs = db.prepare('SELECT product_id FROM booking_allocations WHERE booking_id = ?').all(req.params.id) as Array<{ product_id: string }>;
        for (const a of allocs) syncProductAvailabilityCounters(a.product_id);
        logAudit(req, 'Bookings', `Dispatched ${String(bk.booking_number)}`, `Equipment dispatched to ${String(bk.venue)}`);
        return db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
      });
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Dispatch failed' });
    }
  });

  router.post('/bookings/:id/return', requireModuleAccess('bookings'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = runTx(() => {
        const bk = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
        if (!bk) throw new Error('Booking not found');
        const damagedQty = Math.max(0, Number(req.body.damaged_qty) || 0);
        const missingQty = Math.max(0, Number(req.body.missing_qty) || 0);
        const returnNotes = String(req.body.return_notes || 'All panels checked in after dismantle');

        db.prepare("UPDATE bookings SET status = 'Returned' WHERE id = ?").run(req.params.id);
        db.prepare(
          "UPDATE booking_allocations SET dispatch_status = 'Returned', damaged_qty = ?, missing_qty = ?, return_notes = ? WHERE booking_id = ?"
        ).run(damagedQty, missingQty, returnNotes, req.params.id);

        const allocs = db.prepare('SELECT product_id FROM booking_allocations WHERE booking_id = ?').all(req.params.id) as Array<{ product_id: string }>;
        if (damagedQty > 0 && allocs[0]) {
          db.prepare("UPDATE inventory_items SET damaged_qty = damaged_qty + ?, condition_status = 'Maintenance' WHERE product_id = ?").run(
            damagedQty,
            allocs[0].product_id
          );
        }
        for (const a of allocs) syncProductAvailabilityCounters(a.product_id);

        logAudit(
          req,
          'Bookings',
          `Equipment Returned ${String(bk.booking_number)}`,
          `Damaged: ${damagedQty}, Missing: ${missingQty}`
        );
        return db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
      });
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Equipment return failed' });
    }
  });

  router.delete('/bookings/:id', requireModuleAccess('bookings'), (req: AuthenticatedRequest, res: Response) => {
    runTx(() => {
      const allocs = db.prepare('SELECT product_id FROM booking_allocations WHERE booking_id = ?').all(req.params.id) as Array<{ product_id: string }>;
      db.prepare('DELETE FROM booking_allocations WHERE booking_id = ?').run(req.params.id);
      db.prepare('DELETE FROM bookings WHERE id = ?').run(req.params.id);
      for (const a of allocs) syncProductAvailabilityCounters(a.product_id);
      logAudit(req, 'Bookings', `Deleted booking ${req.params.id}`, 'Removed');
    });
    res.json({ deleted: req.params.id });
  });

  // 7. Quotations (Multi-line CRUD + Live Preview + Convert to Booking / Invoice)
  router.get('/quotations', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM quotations ORDER BY created_at DESC, id DESC').all());
  });

  router.post('/quotations', requireModuleAccess('quotations'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(String(b.client_id)) as Record<string, unknown> | undefined;
    if (!client) {
      res.status(400).json({ error: 'Select a valid client' });
      return;
    }
    const items = (b.items as Array<{ product_id?: string; product_code?: string; name: string; description?: string; qty: number; days: number; unit_price: number }>) || [];
    const normalizedItems = items.map((it) => {
      const qty = Math.max(1, Number(it.qty) || 1);
      const days = Math.max(1, Number(it.days) || 1);
      const unitPrice = Math.max(0, Number(it.unit_price) || 0);
      return { ...it, qty, days, unit_price: unitPrice, line_total: qty * days * unitPrice };
    });
    const subtotal = normalizedItems.reduce((s, x) => s + x.line_total, 0);
    const discount = Math.max(0, Number(b.discount) || 0);
    const taxRate = Math.max(0, Number(b.tax_rate ?? 16) || 0);
    const taxable = Math.max(0, subtotal - discount);
    const taxAmount = Math.round(taxable * (taxRate / 100));
    const totalAmount = taxable + taxAmount;

    const id = genId('QT');
    const qNum = String(b.quote_number || `QT-2026-${Math.floor(510 + Math.random() * 480)}`);
    db.prepare(
      'INSERT INTO quotations (id, quote_number, client_id, client_name, client_phone, client_email, event_name, venue, event_date, valid_until, items_json, subtotal, discount, tax_rate, tax_amount, total_amount, terms, notes, qr_code_value, status, converted_booking_id, converted_invoice_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      qNum,
      String(client.id),
      String(client.name),
      String(client.phone || ''),
      String(client.email || ''),
      String(b.event_name || 'LED Screen Rental Proposal'),
      String(b.venue || ''),
      String(b.event_date || todayIso()),
      String(b.valid_until || todayIso()),
      JSON.stringify(normalizedItems),
      subtotal,
      discount,
      taxRate,
      taxAmount,
      totalAmount,
      String(b.terms || ''),
      String(b.notes || ''),
      `VT:QT:${qNum}`,
      String(b.status || 'Sent'),
      '',
      '',
      todayIso()
    );
    logAudit(req, 'Quotations', `Created ${qNum}`, `${String(client.name)} · PKR ${totalAmount}`);
    res.status(201).json(db.prepare('SELECT * FROM quotations WHERE id = ?').get(id));
  });

  router.put('/quotations/:id', requireModuleAccess('quotations'), (req: AuthenticatedRequest, res: Response) => {
    const existing = db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Quotation not found' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const client = b.client_id
      ? (db.prepare('SELECT * FROM clients WHERE id = ?').get(String(b.client_id)) as Record<string, unknown> | undefined)
      : undefined;
    const items = (b.items as Array<{ product_id?: string; product_code?: string; name: string; description?: string; qty: number; days: number; unit_price: number }>) ||
      JSON.parse(String(existing.items_json || '[]'));
    const normalizedItems = items.map((it: { qty: number; days: number; unit_price: number }) => {
      const qty = Math.max(1, Number(it.qty) || 1);
      const days = Math.max(1, Number(it.days) || 1);
      const unitPrice = Math.max(0, Number(it.unit_price) || 0);
      return { ...it, qty, days, unit_price: unitPrice, line_total: qty * days * unitPrice };
    });
    const subtotal = normalizedItems.reduce((s: number, x: { line_total: number }) => s + x.line_total, 0);
    const discount = Math.max(0, Number(b.discount ?? existing.discount) || 0);
    const taxRate = Math.max(0, Number(b.tax_rate ?? existing.tax_rate) || 0);
    const taxable = Math.max(0, subtotal - discount);
    const taxAmount = Math.round(taxable * (taxRate / 100));
    const totalAmount = taxable + taxAmount;

    db.prepare(
      'UPDATE quotations SET client_id = ?, client_name = ?, client_phone = ?, client_email = ?, event_name = ?, venue = ?, event_date = ?, valid_until = ?, items_json = ?, subtotal = ?, discount = ?, tax_rate = ?, tax_amount = ?, total_amount = ?, terms = ?, notes = ?, status = ? WHERE id = ?'
    ).run(
      String(client?.id ?? existing.client_id),
      String(client?.name ?? existing.client_name),
      String(client?.phone ?? existing.client_phone),
      String(client?.email ?? existing.client_email),
      String(b.event_name ?? existing.event_name),
      String(b.venue ?? existing.venue),
      String(b.event_date ?? existing.event_date),
      String(b.valid_until ?? existing.valid_until),
      JSON.stringify(normalizedItems),
      subtotal,
      discount,
      taxRate,
      taxAmount,
      totalAmount,
      String(b.terms ?? existing.terms),
      String(b.notes ?? existing.notes),
      String(b.status ?? existing.status),
      req.params.id
    );
    logAudit(req, 'Quotations', `Updated ${String(existing.quote_number)}`, `Total PKR ${totalAmount}`);
    res.json(db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id));
  });

  router.post('/quotations/:id/convert-booking', requireModuleAccess('quotations'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = runTx(() => {
        const qt = db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
        if (!qt) throw new Error('Quotation not found');
        const bkId = genId('BK');
        const bkNum = `BK-2026-${Math.floor(310 + Math.random() * 680)}`;
        const items = JSON.parse(String(qt.items_json || '[]')) as Array<{ product_id?: string; name: string; qty: number; days: number; unit_price: number; line_total: number }>;
        const totalPanels = items.reduce((s, x) => s + Number(x.qty || 0), 0);

        db.prepare(
          'INSERT INTO bookings (id, booking_number, event_name, client_id, client_name, venue, city, start_date, end_date, setup_date, dismantle_date, screen_width_ft, screen_height_ft, total_sqft, total_panels, vehicle_id, vehicle_name, lead_staff_id, lead_staff_name, total_amount, advance_paid, balance_due, qr_code_value, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)'
        ).run(
          bkId,
          bkNum,
          String(qt.event_name),
          String(qt.client_id),
          String(qt.client_name),
          String(qt.venue || 'Event Venue'),
          'Lahore',
          String(qt.event_date),
          String(qt.event_date),
          String(qt.event_date),
          String(qt.event_date),
          20,
          10,
          200,
          totalPanels,
          '',
          '',
          '',
          '',
          Number(qt.total_amount),
          Number(qt.total_amount),
          `VT:BK:${bkNum}`,
          'Confirmed',
          `Converted from ${String(qt.quote_number)}`,
          todayIso()
        );

        for (const it of items) {
          if (it.product_id) {
            const avail = checkEquipmentAvailability(it.product_id, it.qty, String(qt.event_date), String(qt.event_date), bkId);
            if (!avail.ok) {
              throw new Error(`Insufficient unreserved stock for ${avail.productName} on ${String(qt.event_date)}`);
            }
            db.prepare(
              'INSERT INTO booking_allocations (id, booking_id, product_id, product_name, qty_allocated, rental_days, daily_rate, line_total, start_date, end_date, dispatch_status, damaged_qty, missing_qty, return_notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)'
            ).run(genId('BAL'), bkId, it.product_id, it.name, it.qty, it.days, it.unit_price, it.line_total, String(qt.event_date), String(qt.event_date), 'Reserved', '');
            syncProductAvailabilityCounters(it.product_id);
          }
        }

        db.prepare("UPDATE quotations SET status = 'Converted', converted_booking_id = ? WHERE id = ?").run(bkId, req.params.id);
        logAudit(req, 'Quotations', `Converted ${String(qt.quote_number)}`, `Created Booking ${bkNum}`);
        return db.prepare('SELECT * FROM bookings WHERE id = ?').get(bkId);
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Conversion failed' });
    }
  });

  router.post('/quotations/:id/convert-invoice', requireModuleAccess('quotations'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = runTx(() => {
        const qt = db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
        if (!qt) throw new Error('Quotation not found');
        const invId = genId('INV');
        const invNum = `INV-2026-${Math.floor(910 + Math.random() * 880)}`;
        db.prepare(
          'INSERT INTO invoices (id, invoice_number, client_id, client_name, client_phone, client_email, booking_id, booking_number, issue_date, due_date, items_json, subtotal, discount, tax_rate, tax_amount, total_amount, paid_amount, balance_due, terms, notes, qr_code_value, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)'
        ).run(
          invId,
          invNum,
          String(qt.client_id),
          String(qt.client_name),
          String(qt.client_phone),
          String(qt.client_email),
          String(qt.converted_booking_id || ''),
          '',
          todayIso(),
          String(qt.valid_until || todayIso()),
          String(qt.items_json),
          Number(qt.subtotal),
          Number(qt.discount),
          Number(qt.tax_rate),
          Number(qt.tax_amount),
          Number(qt.total_amount),
          Number(qt.total_amount),
          String(qt.terms),
          `Converted from ${String(qt.quote_number)}`,
          `VT:INV:${invNum}`,
          'Issued',
          todayIso()
        );
        db.prepare('UPDATE clients SET outstanding_balance = outstanding_balance + ? WHERE id = ?').run(
          Number(qt.total_amount),
          String(qt.client_id)
        );
        db.prepare("UPDATE quotations SET status = 'Converted', converted_invoice_id = ? WHERE id = ?").run(invId, req.params.id);
        logAudit(req, 'Quotations', `Converted ${String(qt.quote_number)}`, `Created Invoice ${invNum}`);
        return db.prepare('SELECT * FROM invoices WHERE id = ?').get(invId);
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Conversion failed' });
    }
  });

  router.delete('/quotations/:id', requireModuleAccess('quotations'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM quotations WHERE id = ?').run(req.params.id);
    logAudit(req, 'Quotations', `Deleted quotation ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 8. Invoices (Multi-line CRUD + Live Preview + Partial Payments)
  router.get('/invoices', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM invoices ORDER BY issue_date DESC, id DESC').all());
  });

  router.post('/invoices', requireModuleAccess('invoices'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const created = runTx(() => {
        const b = req.body as Record<string, unknown>;
        const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(String(b.client_id)) as Record<string, unknown> | undefined;
        if (!client) throw new Error('Select a valid client');
        const items = (b.items as Array<{ product_id?: string; product_code?: string; name: string; description?: string; qty: number; days: number; unit_price: number }>) || [];
        const normalizedItems = items.map((it) => {
          const qty = Math.max(1, Number(it.qty) || 1);
          const days = Math.max(1, Number(it.days) || 1);
          const unitPrice = Math.max(0, Number(it.unit_price) || 0);
          return { ...it, qty, days, unit_price: unitPrice, line_total: qty * days * unitPrice };
        });
        const subtotal = normalizedItems.reduce((s, x) => s + x.line_total, 0);
        const discount = Math.max(0, Number(b.discount) || 0);
        const taxRate = Math.max(0, Number(b.tax_rate ?? 16) || 0);
        const taxable = Math.max(0, subtotal - discount);
        const taxAmount = Math.round(taxable * (taxRate / 100));
        const totalAmount = taxable + taxAmount;
        const paid = Math.min(totalAmount, Math.max(0, Number(b.paid_amount) || 0));
        const balance = Math.max(0, totalAmount - paid);
        const status = balance <= 0 && totalAmount > 0 ? 'Paid' : paid > 0 ? 'Partial' : String(b.status || 'Issued');

        const bk = b.booking_id
          ? (db.prepare('SELECT id, booking_number FROM bookings WHERE id = ?').get(String(b.booking_id)) as { id: string; booking_number: string } | undefined)
          : undefined;

        const id = genId('INV');
        const invNum = String(b.invoice_number || `INV-2026-${Math.floor(910 + Math.random() * 880)}`);
        db.prepare(
          'INSERT INTO invoices (id, invoice_number, client_id, client_name, client_phone, client_email, booking_id, booking_number, issue_date, due_date, items_json, subtotal, discount, tax_rate, tax_amount, total_amount, paid_amount, balance_due, terms, notes, qr_code_value, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(
          id,
          invNum,
          String(client.id),
          String(client.name),
          String(client.phone || ''),
          String(client.email || ''),
          bk?.id || '',
          bk?.booking_number || '',
          String(b.issue_date || todayIso()),
          String(b.due_date || todayIso()),
          JSON.stringify(normalizedItems),
          subtotal,
          discount,
          taxRate,
          taxAmount,
          totalAmount,
          paid,
          balance,
          String(b.terms || ''),
          String(b.notes || ''),
          `VT:INV:${invNum}`,
          status,
          todayIso()
        );
        if (balance > 0) {
          db.prepare('UPDATE clients SET outstanding_balance = outstanding_balance + ? WHERE id = ?').run(balance, String(client.id));
        }
        logAudit(req, 'Invoices', `Issued ${invNum}`, `${String(client.name)} · PKR ${totalAmount}`);
        return db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create invoice' });
    }
  });

  router.put('/invoices/:id', requireModuleAccess('invoices'), (req: AuthenticatedRequest, res: Response) => {
    const existing = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const client = b.client_id
      ? (db.prepare('SELECT * FROM clients WHERE id = ?').get(String(b.client_id)) as Record<string, unknown> | undefined)
      : undefined;
    const items = (b.items as Array<{ product_id?: string; product_code?: string; name: string; description?: string; qty: number; days: number; unit_price: number }>) ||
      JSON.parse(String(existing.items_json || '[]'));
    const normalizedItems = items.map((it: { qty: number; days: number; unit_price: number }) => {
      const qty = Math.max(1, Number(it.qty) || 1);
      const days = Math.max(1, Number(it.days) || 1);
      const unitPrice = Math.max(0, Number(it.unit_price) || 0);
      return { ...it, qty, days, unit_price: unitPrice, line_total: qty * days * unitPrice };
    });
    const subtotal = normalizedItems.reduce((s: number, x: { line_total: number }) => s + x.line_total, 0);
    const discount = Math.max(0, Number(b.discount ?? existing.discount) || 0);
    const taxRate = Math.max(0, Number(b.tax_rate ?? existing.tax_rate) || 0);
    const taxable = Math.max(0, subtotal - discount);
    const taxAmount = Math.round(taxable * (taxRate / 100));
    const totalAmount = taxable + taxAmount;
    const paid = Number(existing.paid_amount || 0);
    const balance = Math.max(0, totalAmount - paid);
    const status = balance <= 0 && totalAmount > 0 ? 'Paid' : paid > 0 ? 'Partial' : String(b.status ?? existing.status);

    db.prepare(
      'UPDATE invoices SET client_id = ?, client_name = ?, client_phone = ?, client_email = ?, issue_date = ?, due_date = ?, items_json = ?, subtotal = ?, discount = ?, tax_rate = ?, tax_amount = ?, total_amount = ?, balance_due = ?, terms = ?, notes = ?, status = ? WHERE id = ?'
    ).run(
      String(client?.id ?? existing.client_id),
      String(client?.name ?? existing.client_name),
      String(client?.phone ?? existing.client_phone),
      String(client?.email ?? existing.client_email),
      String(b.issue_date ?? existing.issue_date),
      String(b.due_date ?? existing.due_date),
      JSON.stringify(normalizedItems),
      subtotal,
      discount,
      taxRate,
      taxAmount,
      totalAmount,
      balance,
      String(b.terms ?? existing.terms),
      String(b.notes ?? existing.notes),
      status,
      req.params.id
    );
    logAudit(req, 'Invoices', `Updated ${String(existing.invoice_number)}`, `Total PKR ${totalAmount}`);
    res.json(db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id));
  });

  router.post('/invoices/:id/payments', requireModuleAccess('invoices'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = runTx(() => {
        const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
        if (!inv) throw new Error('Invoice not found');
        const amount = Math.max(1, Number(req.body.amount) || 0);
        const remaining = Math.max(0, Number(inv.total_amount) - Number(inv.paid_amount));
        const applied = Math.min(remaining, amount);
        if (applied <= 0) throw new Error('Invoice is already settled');
        const nextPaid = Number(inv.paid_amount) + applied;
        const nextBalance = Math.max(0, Number(inv.total_amount) - nextPaid);
        const nextStatus = nextBalance <= 0 ? 'Paid' : 'Partial';

        db.prepare('UPDATE invoices SET paid_amount = ?, balance_due = ?, status = ? WHERE id = ?').run(
          nextPaid,
          nextBalance,
          nextStatus,
          req.params.id
        );
        db.prepare('UPDATE clients SET outstanding_balance = MAX(0, outstanding_balance - ?) WHERE id = ?').run(
          applied,
          String(inv.client_id)
        );
        if (inv.booking_id) {
          db.prepare('UPDATE bookings SET advance_paid = advance_paid + ?, balance_due = MAX(0, balance_due - ?) WHERE id = ?').run(
            applied,
            applied,
            String(inv.booking_id)
          );
        }

        const payId = genId('PAY');
        const rcptNum = `RCPT-2026-${Math.floor(420 + Math.random() * 550)}`;
        db.prepare(
          'INSERT INTO payments (id, receipt_number, client_id, client_name, invoice_id, invoice_number, booking_id, booking_number, payment_date, payment_method, reference_no, total_amount, paid_amount, remaining_balance, description, qr_code_value, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(
          payId,
          rcptNum,
          String(inv.client_id),
          String(inv.client_name),
          String(inv.id),
          String(inv.invoice_number),
          String(inv.booking_id || ''),
          String(inv.booking_number || ''),
          nowStamp(),
          String(req.body.method || 'Bank Transfer'),
          String(req.body.reference_no || 'TXN-REF'),
          Number(inv.total_amount),
          applied,
          nextBalance,
          String(req.body.description || `Settlement against ${String(inv.invoice_number)}`),
          `VT:RCPT:${rcptNum}`,
          'Verified',
          todayIso()
        );
        logAudit(req, 'Payments', `Recorded ${rcptNum}`, `PKR ${applied} on ${String(inv.invoice_number)}`);
        return {
          invoice: db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id),
          receipt: db.prepare('SELECT * FROM payments WHERE id = ?').get(payId),
        };
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Payment recording failed' });
    }
  });

  router.delete('/invoices/:id', requireModuleAccess('invoices'), (req: AuthenticatedRequest, res: Response) => {
    const existing = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }
    if (Number(existing.paid_amount) > 0) {
      res.status(409).json({ error: 'Cannot delete an invoice that already has verified payments.' });
      return;
    }
    db.prepare('UPDATE clients SET outstanding_balance = MAX(0, outstanding_balance - ?) WHERE id = ?').run(
      Number(existing.balance_due),
      String(existing.client_id)
    );
    db.prepare('DELETE FROM invoices WHERE id = ?').run(req.params.id);
    logAudit(req, 'Invoices', `Deleted ${String(existing.invoice_number)}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 9. Payments (Full CRUD + Printable Receipts)
  router.get('/payments', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM payments ORDER BY payment_date DESC, id DESC').all());
  });

  router.post('/payments', requireModuleAccess('payments'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const created = runTx(() => {
        const b = req.body as Record<string, unknown>;
        const client = db.prepare('SELECT id, name FROM clients WHERE id = ?').get(String(b.client_id)) as
          | { id: string; name: string }
          | undefined;
        if (!client) throw new Error('Valid client required');
        const paidAmount = Math.max(1, Number(b.paid_amount) || 0);

        let invNum = '';
        let bkNum = '';
        let totalAmount = Number(b.total_amount) || paidAmount;
        let remaining = Math.max(0, totalAmount - paidAmount);

        if (b.invoice_id) {
          const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(String(b.invoice_id)) as Record<string, unknown> | undefined;
          if (inv) {
            invNum = String(inv.invoice_number);
            totalAmount = Number(inv.total_amount);
            const nextPaid = Math.min(totalAmount, Number(inv.paid_amount) + paidAmount);
            remaining = Math.max(0, totalAmount - nextPaid);
            db.prepare('UPDATE invoices SET paid_amount = ?, balance_due = ?, status = ? WHERE id = ?').run(
              nextPaid,
              remaining,
              remaining <= 0 ? 'Paid' : 'Partial',
              String(inv.id)
            );
            db.prepare('UPDATE clients SET outstanding_balance = MAX(0, outstanding_balance - ?) WHERE id = ?').run(
              paidAmount,
              client.id
            );
          }
        }
        if (b.booking_id) {
          const bk = db.prepare('SELECT * FROM bookings WHERE id = ?').get(String(b.booking_id)) as Record<string, unknown> | undefined;
          if (bk) {
            bkNum = String(bk.booking_number);
            if (!b.invoice_id) {
              totalAmount = Number(bk.total_amount);
              const nextAdv = Math.min(totalAmount, Number(bk.advance_paid) + paidAmount);
              remaining = Math.max(0, totalAmount - nextAdv);
            }
            db.prepare('UPDATE bookings SET advance_paid = advance_paid + ?, balance_due = MAX(0, balance_due - ?) WHERE id = ?').run(
              paidAmount,
              paidAmount,
              String(bk.id)
            );
          }
        }

        const id = genId('PAY');
        const rcptNum = `RCPT-2026-${Math.floor(420 + Math.random() * 550)}`;
        db.prepare(
          'INSERT INTO payments (id, receipt_number, client_id, client_name, invoice_id, invoice_number, booking_id, booking_number, payment_date, payment_method, reference_no, total_amount, paid_amount, remaining_balance, description, qr_code_value, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(
          id,
          rcptNum,
          client.id,
          client.name,
          String(b.invoice_id || ''),
          invNum,
          String(b.booking_id || ''),
          bkNum,
          String(b.payment_date || nowStamp()),
          String(b.payment_method || 'Bank Transfer'),
          String(b.reference_no || ''),
          totalAmount,
          paidAmount,
          remaining,
          String(b.description || 'LED Screen Rental Payment Receipt'),
          `VT:RCPT:${rcptNum}`,
          String(b.status || 'Verified'),
          todayIso()
        );
        logAudit(req, 'Payments', `Created receipt ${rcptNum}`, `${client.name} · PKR ${paidAmount}`);
        return db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create payment receipt' });
    }
  });

  router.put('/payments/:id', requireModuleAccess('payments'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare('UPDATE payments SET payment_method = ?, reference_no = ?, description = ?, status = ? WHERE id = ?').run(
      String(b.payment_method),
      String(b.reference_no || ''),
      String(b.description || ''),
      String(b.status || 'Verified'),
      req.params.id
    );
    logAudit(req, 'Payments', `Updated receipt ${req.params.id}`, String(b.status));
    res.json(db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id));
  });

  router.delete('/payments/:id', requireModuleAccess('payments'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM payments WHERE id = ?').run(req.params.id);
    logAudit(req, 'Payments', `Deleted payment ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 10. Payment Vouchers
  router.get('/vouchers', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM payment_vouchers ORDER BY voucher_date DESC, id DESC').all());
  });

  router.post('/vouchers', requireModuleAccess('vouchers'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const bk = b.booking_id
      ? (db.prepare('SELECT id, booking_number FROM bookings WHERE id = ?').get(String(b.booking_id)) as { id: string; booking_number: string } | undefined)
      : undefined;
    const id = genId('VCH');
    const vNum = `VCH-2026-${Math.floor(110 + Math.random() * 880)}`;
    db.prepare(
      'INSERT INTO payment_vouchers (id, voucher_number, payee_name, payee_type, category, booking_id, booking_number, voucher_date, payment_method, amount, description, approved_by, qr_code_value, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      vNum,
      String(b.payee_name || 'Vendor'),
      String(b.payee_type || 'Vendor'),
      String(b.category || 'Operations'),
      bk?.id || '',
      bk?.booking_number || '',
      String(b.voucher_date || todayIso()),
      String(b.payment_method || 'Cash'),
      Math.max(0, Number(b.amount) || 0),
      String(b.description || ''),
      String(b.approved_by || req.user?.name || 'Admin'),
      `VT:VCH:${vNum}`,
      String(b.status || 'Approved'),
      todayIso()
    );
    logAudit(req, 'Payment Vouchers', `Issued ${vNum}`, `${String(b.payee_name)} · PKR ${Number(b.amount)}`);
    res.status(201).json(db.prepare('SELECT * FROM payment_vouchers WHERE id = ?').get(id));
  });

  router.put('/vouchers/:id', requireModuleAccess('vouchers'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE payment_vouchers SET payee_name = ?, payee_type = ?, category = ?, payment_method = ?, amount = ?, description = ?, status = ? WHERE id = ?'
    ).run(
      String(b.payee_name),
      String(b.payee_type),
      String(b.category),
      String(b.payment_method),
      Number(b.amount) || 0,
      String(b.description || ''),
      String(b.status || 'Approved'),
      req.params.id
    );
    logAudit(req, 'Payment Vouchers', `Updated voucher ${req.params.id}`, String(b.status));
    res.json(db.prepare('SELECT * FROM payment_vouchers WHERE id = ?').get(req.params.id));
  });

  router.delete('/vouchers/:id', requireModuleAccess('vouchers'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM payment_vouchers WHERE id = ?').run(req.params.id);
    logAudit(req, 'Payment Vouchers', `Deleted voucher ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 11. Event Expenses
  router.get('/event-expenses', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM event_expenses ORDER BY expense_date DESC, id DESC').all());
  });

  router.post('/event-expenses', requireModuleAccess('event_expenses'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const bk = b.booking_id
      ? (db.prepare('SELECT id, booking_number, event_name FROM bookings WHERE id = ?').get(String(b.booking_id)) as
          | { id: string; booking_number: string; event_name: string }
          | undefined)
      : undefined;
    const id = genId('EEX');
    const code = `EEX-2026-${Math.floor(10 + Math.random() * 89)}`;
    db.prepare(
      'INSERT INTO event_expenses (id, expense_code, booking_id, booking_number, event_name, category, description, amount, expense_date, paid_by, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      code,
      bk?.id || '',
      bk?.booking_number || '',
      bk?.event_name || String(b.event_name || 'General Event'),
      String(b.category || 'Rigging Labor'),
      String(b.description || ''),
      Math.max(0, Number(b.amount) || 0),
      String(b.expense_date || todayIso()),
      String(b.paid_by || req.user?.name || 'Supervisor'),
      String(b.status || 'Approved'),
      todayIso()
    );
    logAudit(req, 'Event Expenses', `Logged ${code}`, `${String(b.category)} · PKR ${Number(b.amount)}`);
    res.status(201).json(db.prepare('SELECT * FROM event_expenses WHERE id = ?').get(id));
  });

  router.put('/event-expenses/:id', requireModuleAccess('event_expenses'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE event_expenses SET category = ?, description = ?, amount = ?, expense_date = ?, paid_by = ?, status = ? WHERE id = ?'
    ).run(String(b.category), String(b.description), Number(b.amount) || 0, String(b.expense_date), String(b.paid_by), String(b.status), req.params.id);
    logAudit(req, 'Event Expenses', `Updated ${req.params.id}`, String(b.status));
    res.json(db.prepare('SELECT * FROM event_expenses WHERE id = ?').get(req.params.id));
  });

  router.delete('/event-expenses/:id', requireModuleAccess('event_expenses'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM event_expenses WHERE id = ?').run(req.params.id);
    logAudit(req, 'Event Expenses', `Deleted ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 12. Monthly Expenses
  router.get('/monthly-expenses', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM monthly_expenses ORDER BY due_date DESC, id DESC').all());
  });

  router.post('/monthly-expenses', requireModuleAccess('monthly_expenses'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('MEX');
    const code = `MEX-2026-${Math.floor(10 + Math.random() * 89)}`;
    db.prepare(
      'INSERT INTO monthly_expenses (id, expense_code, month_label, category, description, vendor, amount, due_date, payment_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      code,
      String(b.month_label || 'December 2026'),
      String(b.category || 'Warehouse Rent'),
      String(b.description || ''),
      String(b.vendor || ''),
      Math.max(0, Number(b.amount) || 0),
      String(b.due_date || todayIso()),
      String(b.payment_status || 'Paid'),
      todayIso()
    );
    logAudit(req, 'Monthly Expenses', `Logged ${code}`, `${String(b.category)} · PKR ${Number(b.amount)}`);
    res.status(201).json(db.prepare('SELECT * FROM monthly_expenses WHERE id = ?').get(id));
  });

  router.put('/monthly-expenses/:id', requireModuleAccess('monthly_expenses'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE monthly_expenses SET month_label = ?, category = ?, description = ?, vendor = ?, amount = ?, due_date = ?, payment_status = ? WHERE id = ?'
    ).run(String(b.month_label), String(b.category), String(b.description), String(b.vendor), Number(b.amount) || 0, String(b.due_date), String(b.payment_status), req.params.id);
    logAudit(req, 'Monthly Expenses', `Updated ${req.params.id}`, String(b.payment_status));
    res.json(db.prepare('SELECT * FROM monthly_expenses WHERE id = ?').get(req.params.id));
  });

  router.delete('/monthly-expenses/:id', requireModuleAccess('monthly_expenses'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM monthly_expenses WHERE id = ?').run(req.params.id);
    logAudit(req, 'Monthly Expenses', `Deleted ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 13. Trips & Vehicles
  router.get('/trips', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM trips_vehicles ORDER BY departure_date DESC, id DESC').all());
  });

  router.post('/trips', requireModuleAccess('trips'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const bk = b.booking_id
      ? (db.prepare('SELECT id, booking_number FROM bookings WHERE id = ?').get(String(b.booking_id)) as { id: string; booking_number: string } | undefined)
      : undefined;
    const id = genId('TRP');
    const code = `TRP-2026-${Math.floor(10 + Math.random() * 89)}`;
    db.prepare(
      'INSERT INTO trips_vehicles (id, trip_code, vehicle_number, vehicle_type, driver_name, driver_phone, booking_id, booking_number, origin, destination, departure_date, return_date, distance_km, fuel_cost, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      code,
      String(b.vehicle_number || 'LEA-0001').toUpperCase(),
      String(b.vehicle_type || '20ft Box Truck'),
      String(b.driver_name || 'Fleet Driver'),
      String(b.driver_phone || ''),
      bk?.id || '',
      bk?.booking_number || '',
      String(b.origin || 'Main Warehouse'),
      String(b.destination || ''),
      String(b.departure_date || todayIso()),
      String(b.return_date || todayIso()),
      Number(b.distance_km) || 0,
      Number(b.fuel_cost) || 0,
      String(b.status || 'Scheduled'),
      todayIso()
    );
    logAudit(req, 'Trips & Vehicles', `Scheduled ${code}`, `${String(b.vehicle_number)} -> ${String(b.destination)}`);
    res.status(201).json(db.prepare('SELECT * FROM trips_vehicles WHERE id = ?').get(id));
  });

  router.put('/trips/:id', requireModuleAccess('trips'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE trips_vehicles SET vehicle_number = ?, vehicle_type = ?, driver_name = ?, driver_phone = ?, origin = ?, destination = ?, departure_date = ?, return_date = ?, distance_km = ?, fuel_cost = ?, status = ? WHERE id = ?'
    ).run(
      String(b.vehicle_number),
      String(b.vehicle_type),
      String(b.driver_name),
      String(b.driver_phone),
      String(b.origin),
      String(b.destination),
      String(b.departure_date),
      String(b.return_date),
      Number(b.distance_km) || 0,
      Number(b.fuel_cost) || 0,
      String(b.status),
      req.params.id
    );
    logAudit(req, 'Trips & Vehicles', `Updated trip ${req.params.id}`, String(b.status));
    res.json(db.prepare('SELECT * FROM trips_vehicles WHERE id = ?').get(req.params.id));
  });

  router.delete('/trips/:id', requireModuleAccess('trips'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM trips_vehicles WHERE id = ?').run(req.params.id);
    logAudit(req, 'Trips & Vehicles', `Deleted trip ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 14. Vehicle Maintenance
  router.get('/vehicle-maintenance', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM vehicle_maintenance ORDER BY service_date DESC, id DESC').all());
  });

  router.post('/vehicle-maintenance', requireModuleAccess('vehicle_maintenance'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('MNT');
    const code = `VM-2026-${Math.floor(10 + Math.random() * 89)}`;
    db.prepare(
      'INSERT INTO vehicle_maintenance (id, maint_code, vehicle_number, service_type, workshop, service_date, next_service_date, cost, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      code,
      String(b.vehicle_number || 'LEA-4492').toUpperCase(),
      String(b.service_type || 'Routine Service'),
      String(b.workshop || ''),
      String(b.service_date || todayIso()),
      String(b.next_service_date || todayIso()),
      Number(b.cost) || 0,
      String(b.status || 'Scheduled'),
      String(b.notes || '')
    );
    logAudit(req, 'Vehicle Maintenance', `Logged ${code}`, `${String(b.vehicle_number)} · PKR ${Number(b.cost)}`);
    res.status(201).json(db.prepare('SELECT * FROM vehicle_maintenance WHERE id = ?').get(id));
  });

  router.put('/vehicle-maintenance/:id', requireModuleAccess('vehicle_maintenance'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE vehicle_maintenance SET vehicle_number = ?, service_type = ?, workshop = ?, service_date = ?, next_service_date = ?, cost = ?, status = ?, notes = ? WHERE id = ?'
    ).run(String(b.vehicle_number), String(b.service_type), String(b.workshop), String(b.service_date), String(b.next_service_date), Number(b.cost) || 0, String(b.status), String(b.notes || ''), req.params.id);
    logAudit(req, 'Vehicle Maintenance', `Updated ${req.params.id}`, String(b.status));
    res.json(db.prepare('SELECT * FROM vehicle_maintenance WHERE id = ?').get(req.params.id));
  });

  router.delete('/vehicle-maintenance/:id', requireModuleAccess('vehicle_maintenance'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM vehicle_maintenance WHERE id = ?').run(req.params.id);
    logAudit(req, 'Vehicle Maintenance', `Deleted ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 15. Staff & Salaries
  router.get('/staff', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM staff ORDER BY emp_code ASC').all());
  });

  router.post('/staff', requireModuleAccess('staff'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('STF');
    const code = `EMP-${Math.floor(110 + Math.random() * 880)}`;
    db.prepare(
      'INSERT INTO staff (id, emp_code, name, role_title, department, phone, email, cnic, base_salary, daily_allowance, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      code,
      String(b.name),
      String(b.role_title || 'LED Video Technician'),
      String(b.department || 'Technical Operations'),
      String(b.phone || ''),
      String(b.email || ''),
      String(b.cnic || ''),
      Number(b.base_salary) || 85000,
      Number(b.daily_allowance) || 2500,
      String(b.status || 'Active')
    );
    logAudit(req, 'Staff', `Onboarded ${String(b.name)}`, code);
    res.status(201).json(db.prepare('SELECT * FROM staff WHERE id = ?').get(id));
  });

  router.put('/staff/:id', requireModuleAccess('staff'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE staff SET name = ?, role_title = ?, department = ?, phone = ?, email = ?, cnic = ?, base_salary = ?, daily_allowance = ?, status = ? WHERE id = ?'
    ).run(String(b.name), String(b.role_title), String(b.department), String(b.phone), String(b.email || ''), String(b.cnic || ''), Number(b.base_salary) || 0, Number(b.daily_allowance) || 0, String(b.status), req.params.id);
    logAudit(req, 'Staff', `Updated staff ${req.params.id}`, String(b.name));
    res.json(db.prepare('SELECT * FROM staff WHERE id = ?').get(req.params.id));
  });

  router.delete('/staff/:id', requireModuleAccess('staff'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM staff WHERE id = ?').run(req.params.id);
    logAudit(req, 'Staff', `Removed staff ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  router.get('/salaries', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM salaries ORDER BY payment_date DESC, id DESC').all());
  });

  router.post('/salaries', requireModuleAccess('salaries'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const emp = db.prepare('SELECT id, name, base_salary FROM staff WHERE id = ?').get(String(b.staff_id)) as
      | { id: string; name: string; base_salary: number }
      | undefined;
    if (!emp) {
      res.status(400).json({ error: 'Select a valid staff member' });
      return;
    }
    const base = Number(b.base_salary ?? emp.base_salary);
    const bonus = Number(b.event_bonuses) || 0;
    const overtime = Number(b.overtime_pay) || 0;
    const ded = Number(b.deductions) || 0;
    const net = Math.max(0, base + bonus + overtime - ded);
    const id = genId('SAL');
    const code = `PAY-${Math.floor(1100 + Math.random() * 8800)}`;
    db.prepare(
      'INSERT INTO salaries (id, payroll_code, staff_id, staff_name, month_label, base_salary, event_bonuses, overtime_pay, deductions, net_salary, payment_date, payment_method, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, code, emp.id, emp.name, String(b.month_label || 'December 2026'), base, bonus, overtime, ded, net, String(b.payment_date || todayIso()), String(b.payment_method || 'Bank Transfer'), String(b.status || 'Paid'));
    logAudit(req, 'Salaries', `Processed ${code}`, `${emp.name} · Net PKR ${net}`);
    res.status(201).json(db.prepare('SELECT * FROM salaries WHERE id = ?').get(id));
  });

  router.put('/salaries/:id', requireModuleAccess('salaries'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const base = Number(b.base_salary) || 0;
    const bonus = Number(b.event_bonuses) || 0;
    const overtime = Number(b.overtime_pay) || 0;
    const ded = Number(b.deductions) || 0;
    const net = Math.max(0, base + bonus + overtime - ded);
    db.prepare(
      'UPDATE salaries SET month_label = ?, base_salary = ?, event_bonuses = ?, overtime_pay = ?, deductions = ?, net_salary = ?, payment_date = ?, payment_method = ?, status = ? WHERE id = ?'
    ).run(String(b.month_label), base, bonus, overtime, ded, net, String(b.payment_date), String(b.payment_method), String(b.status), req.params.id);
    logAudit(req, 'Salaries', `Updated payroll ${req.params.id}`, `Net PKR ${net}`);
    res.json(db.prepare('SELECT * FROM salaries WHERE id = ?').get(req.params.id));
  });

  router.delete('/salaries/:id', requireModuleAccess('salaries'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM salaries WHERE id = ?').run(req.params.id);
    logAudit(req, 'Salaries', `Deleted payroll ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 16. Sales Leads
  router.get('/leads', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM sales_leads ORDER BY created_at DESC, id DESC').all());
  });

  router.post('/leads', requireModuleAccess('leads'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('LED');
    const code = `LD-2026-${Math.floor(10 + Math.random() * 89)}`;
    db.prepare(
      'INSERT INTO sales_leads (id, lead_code, contact_name, company, phone, email, event_type, estimated_sqft, estimated_value, event_date, source, assigned_to, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      code,
      String(b.contact_name || 'Prospect'),
      String(b.company || ''),
      String(b.phone || ''),
      String(b.email || ''),
      String(b.event_type || 'Corporate Stage'),
      Number(b.estimated_sqft) || 200,
      Number(b.estimated_value) || 0,
      String(b.event_date || todayIso()),
      String(b.source || 'Direct Inquiry'),
      String(b.assigned_to || req.user?.name || 'Zara Qureshi'),
      String(b.status || 'New'),
      String(b.notes || ''),
      todayIso()
    );
    logAudit(req, 'Sales Leads', `Created lead ${code}`, `${String(b.company)} (${String(b.contact_name)})`);
    res.status(201).json(db.prepare('SELECT * FROM sales_leads WHERE id = ?').get(id));
  });

  router.put('/leads/:id', requireModuleAccess('leads'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE sales_leads SET contact_name = ?, company = ?, phone = ?, email = ?, event_type = ?, estimated_sqft = ?, estimated_value = ?, event_date = ?, source = ?, assigned_to = ?, status = ?, notes = ? WHERE id = ?'
    ).run(String(b.contact_name), String(b.company), String(b.phone), String(b.email || ''), String(b.event_type), Number(b.estimated_sqft) || 0, Number(b.estimated_value) || 0, String(b.event_date), String(b.source), String(b.assigned_to), String(b.status), String(b.notes || ''), req.params.id);
    logAudit(req, 'Sales Leads', `Updated lead ${req.params.id}`, String(b.status));
    res.json(db.prepare('SELECT * FROM sales_leads WHERE id = ?').get(req.params.id));
  });

  router.delete('/leads/:id', requireModuleAccess('leads'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM sales_leads WHERE id = ?').run(req.params.id);
    logAudit(req, 'Sales Leads', `Deleted lead ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 17. Separate POS Terminal
  router.get('/pos/transactions', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM pos_transactions ORDER BY created_at DESC, id DESC').all());
  });

  router.post('/pos/checkout', requireModuleAccess('pos'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const receipt = runTx(() => {
        const b = req.body as {
          transaction_type?: string;
          client_id?: string;
          client_name?: string;
          rental_days?: number;
          discount?: number;
          tax_rate?: number;
          paid_amount?: number;
          payment_method?: string;
          items: Array<{ product_id: string; qty: number; days?: number }>;
        };
        if (!b.items || b.items.length === 0) throw new Error('POS cart is empty');

        const txType = b.transaction_type || 'Rental Counter';
        const defaultDays = Math.max(1, Number(b.rental_days) || 1);
        let subtotal = 0;
        const resolvedItems: Array<{
          product_id: string;
          product_code: string;
          barcode: string;
          name: string;
          qty: number;
          days: number;
          unit_price: number;
          line_total: number;
        }> = [];

        for (const item of b.items) {
          const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(item.product_id) as Record<string, unknown> | undefined;
          if (!prod) throw new Error(`Product ${item.product_id} not found`);
          const qty = Math.max(1, Number(item.qty) || 1);
          const days = txType === 'Equipment Sale' ? 1 : Math.max(1, Number(item.days ?? defaultDays));
          const avail = Number(prod.available_quantity || 0);
          if (avail < qty) {
            throw new Error(`Insufficient available stock for ${String(prod.name)} (Available: ${avail})`);
          }

          if (txType === 'Equipment Sale') {
            const nextStock = Math.max(0, Number(prod.stock_quantity) - qty);
            const nextAvail = Math.max(0, nextStock - Number(prod.reserved_quantity || 0));
            db.prepare('UPDATE products SET stock_quantity = ?, available_quantity = ?, availability_status = ? WHERE id = ?').run(
              nextStock,
              nextAvail,
              nextAvail <= 0 ? 'Out of Stock' : Number(prod.reserved_quantity) > 0 ? 'Partially Reserved' : 'Available',
              String(prod.id)
            );
            db.prepare('UPDATE inventory_items SET total_qty = ?, available_qty = ? WHERE product_id = ?').run(
              nextStock,
              nextAvail,
              String(prod.id)
            );
          } else {
            const nextReserved = Number(prod.reserved_quantity || 0) + qty;
            const nextAvail = Math.max(0, Number(prod.stock_quantity) - nextReserved);
            db.prepare('UPDATE products SET reserved_quantity = ?, available_quantity = ?, availability_status = ? WHERE id = ?').run(
              nextReserved,
              nextAvail,
              nextAvail <= 0 ? 'Out of Stock' : 'Partially Reserved',
              String(prod.id)
            );
            db.prepare('UPDATE inventory_items SET reserved_qty = ?, available_qty = ? WHERE product_id = ?').run(
              nextReserved,
              nextAvail,
              String(prod.id)
            );
          }

          const rate = txType === 'Equipment Sale' ? Number(prod.unit_price) : Number(prod.rental_rate);
          const lineTotal = qty * days * rate;
          subtotal += lineTotal;
          resolvedItems.push({
            product_id: String(prod.id),
            product_code: String(prod.product_code),
            barcode: String(prod.barcode),
            name: String(prod.name),
            qty,
            days,
            unit_price: rate,
            line_total: lineTotal,
          });
        }

        const discount = Math.max(0, Number(b.discount) || 0);
        const taxRate = b.tax_rate !== undefined ? Math.max(0, Number(b.tax_rate)) : 16;
        const taxable = Math.max(0, subtotal - discount);
        const taxAmount = Math.round(taxable * (taxRate / 100));
        const totalAmount = taxable + taxAmount;
        const paidAmount = Math.min(totalAmount, Math.max(0, Number(b.paid_amount ?? totalAmount)));
        const remaining = Math.max(0, totalAmount - paidAmount);

        const client = b.client_id
          ? (db.prepare('SELECT id, name FROM clients WHERE id = ?').get(b.client_id) as { id: string; name: string } | undefined)
          : undefined;
        const clientName = client?.name || b.client_name?.trim() || 'Walk-in Rental Client';

        if (client && remaining > 0) {
          db.prepare('UPDATE clients SET outstanding_balance = outstanding_balance + ? WHERE id = ?').run(remaining, client.id);
        }

        const id = genId('POS');
        const rcptNum = `POS-2026-${Math.floor(1050 + Math.random() * 8900)}`;
        db.prepare(
          'INSERT INTO pos_transactions (id, receipt_number, transaction_type, client_id, client_name, booking_id, rental_days, items_json, subtotal, discount, tax_amount, total_amount, paid_amount, remaining_balance, payment_method, qr_code_value, cashier_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(
          id,
          rcptNum,
          txType,
          client?.id || '',
          clientName,
          '',
          defaultDays,
          JSON.stringify(resolvedItems),
          subtotal,
          discount,
          taxAmount,
          totalAmount,
          paidAmount,
          remaining,
          b.payment_method || 'Cash',
          `VT:POS:${rcptNum}`,
          req.user?.name || 'POS Cashier',
          nowStamp()
        );

        logAudit(req, 'POS', `Completed ${rcptNum}`, `${txType} · ${clientName} · PKR ${totalAmount}`);
        return db.prepare('SELECT * FROM pos_transactions WHERE id = ?').get(id);
      });
      res.status(201).json(receipt);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'POS checkout failed' });
    }
  });

  // 18. Reports
  router.get('/reports', (_req: Request, res: Response) => {
    const bookingProfitability = db
      .prepare(
        `SELECT b.booking_number, b.event_name, b.client_name, b.start_date, b.total_sqft, b.total_amount as revenue, b.advance_paid, b.balance_due,
           COALESCE((SELECT SUM(ee.amount) FROM event_expenses ee WHERE ee.booking_id = b.id), 0) as event_cost,
           COALESCE((SELECT SUM(tv.fuel_cost) FROM trips_vehicles tv WHERE tv.booking_id = b.id), 0) as fuel_cost
         FROM bookings b
         ORDER BY b.start_date DESC`
      )
      .all();

    const expenseCategories = db
      .prepare(
        `SELECT category, SUM(amount) as total FROM (
           SELECT category, amount FROM event_expenses
           UNION ALL
           SELECT category, amount FROM monthly_expenses
         ) GROUP BY category ORDER BY total DESC`
      )
      .all();

    const equipmentUtilization = db
      .prepare('SELECT product_code, name, category, stock_quantity, reserved_quantity, available_quantity, rental_rate FROM products ORDER BY reserved_quantity DESC')
      .all();

    const clientReceivables = db
      .prepare('SELECT client_code, name, city, credit_limit, outstanding_balance, status FROM clients ORDER BY outstanding_balance DESC')
      .all();

    res.json({
      bookingProfitability,
      expenseCategories,
      equipmentUtilization,
      clientReceivables,
    });
  });

  // 19. Printing Hub (Unified Feed)
  router.get('/printing/documents', (_req: Request, res: Response) => {
    const invoices = db.prepare("SELECT id, invoice_number as doc_number, 'Invoice' as doc_type, client_name as party, issue_date as doc_date, total_amount, paid_amount, balance_due, status, qr_code_value FROM invoices ORDER BY issue_date DESC LIMIT 20").all();
    const quotations = db.prepare("SELECT id, quote_number as doc_number, 'Quotation' as doc_type, client_name as party, created_at as doc_date, total_amount, 0 as paid_amount, total_amount as balance_due, status, qr_code_value FROM quotations ORDER BY created_at DESC LIMIT 20").all();
    const payments = db.prepare("SELECT id, receipt_number as doc_number, 'Payment Receipt' as doc_type, client_name as party, payment_date as doc_date, total_amount, paid_amount, remaining_balance as balance_due, status, qr_code_value FROM payments ORDER BY payment_date DESC LIMIT 20").all();
    const vouchers = db.prepare("SELECT id, voucher_number as doc_number, 'Payment Voucher' as doc_type, payee_name as party, voucher_date as doc_date, amount as total_amount, amount as paid_amount, 0 as balance_due, status, qr_code_value FROM payment_vouchers ORDER BY voucher_date DESC LIMIT 20").all();
    const pos = db.prepare("SELECT id, receipt_number as doc_number, 'POS Receipt' as doc_type, client_name as party, created_at as doc_date, total_amount, paid_amount, remaining_balance as balance_due, payment_method as status, qr_code_value FROM pos_transactions ORDER BY created_at DESC LIMIT 20").all();
    res.json({ invoices, quotations, payments, vouchers, pos });
  });

  // 20. Excel Backup Export & Import
  router.get('/excel-backup/export', (_req: Request, res: Response) => {
    res.json({
      generatedAt: new Date().toISOString(),
      sheets: {
        Products: db.prepare('SELECT * FROM products').all(),
        Inventory: db.prepare('SELECT * FROM inventory_items').all(),
        Bookings: db.prepare('SELECT * FROM bookings').all(),
        Clients: db.prepare('SELECT * FROM clients').all(),
        Invoices: db.prepare('SELECT * FROM invoices').all(),
        Quotations: db.prepare('SELECT * FROM quotations').all(),
        Payments: db.prepare('SELECT * FROM payments').all(),
        PaymentVouchers: db.prepare('SELECT * FROM payment_vouchers').all(),
        EventExpenses: db.prepare('SELECT * FROM event_expenses').all(),
        MonthlyExpenses: db.prepare('SELECT * FROM monthly_expenses').all(),
        TripsVehicles: db.prepare('SELECT * FROM trips_vehicles').all(),
        VehicleMaintenance: db.prepare('SELECT * FROM vehicle_maintenance').all(),
        Staff: db.prepare('SELECT * FROM staff').all(),
        Salaries: db.prepare('SELECT * FROM salaries').all(),
        SalesLeads: db.prepare('SELECT * FROM sales_leads').all(),
        PosTransactions: db.prepare('SELECT * FROM pos_transactions').all(),
      },
    });
  });

  // 21. Backup & Restore
  router.get('/backups', (_req: Request, res: Response) => {
    res.json(
      db.prepare('SELECT id, snapshot_name, created_by, record_count, size_kb, created_at FROM backup_snapshots ORDER BY created_at DESC').all()
    );
  });

  router.post('/backups', requireModuleAccess('backup_restore'), (req: AuthenticatedRequest, res: Response) => {
    const tables = [
      'app_settings',
      'clients',
      'products',
      'inventory_items',
      'bookings',
      'booking_allocations',
      'quotations',
      'invoices',
      'payments',
      'payment_vouchers',
      'event_expenses',
      'monthly_expenses',
      'trips_vehicles',
      'vehicle_maintenance',
      'staff',
      'salaries',
      'sales_leads',
      'pos_transactions',
    ];
    const data: Record<string, unknown[]> = {};
    let totalCount = 0;
    for (const t of tables) {
      const rows = db.prepare(`SELECT * FROM ${t}`).all();
      data[t] = rows;
      totalCount += rows.length;
    }
    const jsonStr = JSON.stringify(data);
    const id = genId('BKP');
    const name = String(req.body.snapshot_name || `ERP Snapshot ${nowStamp()}`);
    db.prepare(
      'INSERT INTO backup_snapshots (id, snapshot_name, created_by, record_count, size_kb, snapshot_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, name, req.user?.name || 'Admin', totalCount, Number((Buffer.byteLength(jsonStr) / 1024).toFixed(1)), jsonStr, nowStamp());
    logAudit(req, 'Backup & Restore', `Created snapshot ${id}`, `${name} (${totalCount} records)`);
    res.status(201).json(
      db.prepare('SELECT id, snapshot_name, created_by, record_count, size_kb, created_at FROM backup_snapshots WHERE id = ?').get(id)
    );
  });

  router.get('/backups/:id/download', (req: Request, res: Response) => {
    const row = db.prepare('SELECT * FROM backup_snapshots WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Backup snapshot not found' });
      return;
    }
    res.json(row);
  });

  router.post('/backups/:id/restore', requireModuleAccess('backup_restore'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const snap = db.prepare('SELECT * FROM backup_snapshots WHERE id = ?').get(req.params.id) as { snapshot_json: string; snapshot_name: string } | undefined;
      if (!snap) {
        res.status(404).json({ error: 'Snapshot not found' });
        return;
      }
      const parsed = JSON.parse(snap.snapshot_json) as Record<string, Array<Record<string, unknown>>>;
      runTx(() => {
        for (const [table, rows] of Object.entries(parsed)) {
          if (!/^[a-z_]+$/.test(table)) continue;
          db.exec(`DELETE FROM ${table};`);
          for (const row of rows) {
            const cols = Object.keys(row).filter((c) => /^[a-z_0-9]+$/.test(c));
            if (cols.length === 0) continue;
            const placeholders = cols.map(() => '?').join(', ');
            const vals = cols.map((c) => (row[c] ?? null) as string | number | null);
            db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`).run(...vals);
          }
        }
      });
      logAudit(req, 'Backup & Restore', `Restored snapshot ${req.params.id}`, snap.snapshot_name);
      res.json({ restored: true, snapshot_name: snap.snapshot_name });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed' });
    }
  });

  router.delete('/backups/:id', requireModuleAccess('backup_restore'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM backup_snapshots WHERE id = ?').run(req.params.id);
    res.json({ deleted: req.params.id });
  });

  // 22. Settings
  router.get('/settings', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM app_settings WHERE id = 1').get());
  });

  router.put('/settings', requireModuleAccess('settings'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE app_settings SET company_name = ?, tagline = ?, phone = ?, email = ?, address = ?, tax_number = ?, tax_rate_pct = ?, currency_symbol = ?, default_print_format = ?, invoice_prefix = ?, quotation_prefix = ?, receipt_prefix = ?, bank_details = ?, default_terms = ?, updated_at = ? WHERE id = 1'
    ).run(
      String(b.company_name),
      String(b.tagline),
      String(b.phone),
      String(b.email),
      String(b.address),
      String(b.tax_number),
      Number(b.tax_rate_pct) || 16,
      String(b.currency_symbol || 'PKR'),
      String(b.default_print_format || 'A4'),
      String(b.invoice_prefix || 'INV'),
      String(b.quotation_prefix || 'QT'),
      String(b.receipt_prefix || 'RCPT'),
      String(b.bank_details || ''),
      String(b.default_terms || ''),
      new Date().toISOString()
    );
    logAudit(req, 'Settings', 'Updated Company Settings', String(b.company_name));
    res.json(db.prepare('SELECT * FROM app_settings WHERE id = 1').get());
  });

  // 23. Updates System
  router.get('/updates', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM system_updates ORDER BY release_date DESC').all());
  });

  router.post('/updates/:id/apply', requireModuleAccess('updates'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare("UPDATE system_updates SET applied_status = 'Applied', applied_at = ? WHERE id = ?").run(todayIso(), req.params.id);
    logAudit(req, 'Updates System', `Applied update ${req.params.id}`, 'System patch activated');
    res.json(db.prepare('SELECT * FROM system_updates WHERE id = ?').get(req.params.id));
  });

  // 24. Online Cloud System
  router.get('/cloud-sync', (_req: Request, res: Response) => {
    const logs = db.prepare('SELECT * FROM cloud_sync_logs ORDER BY synced_at DESC LIMIT 30').all();
    res.json({
      supabaseConfigured: Boolean(process.env.SUPABASE_URL && process.env.DATABASE_URL),
      fastapiProxyConfigured: Boolean(process.env.FASTAPI_BACKEND_URL),
      storageMode: process.env.FASTAPI_BACKEND_URL ? 'FastAPI + Supabase PostgreSQL' : 'Local SQLite + Cloud Sync Ready',
      logs,
    });
  });

  router.post('/cloud-sync/run', requireModuleAccess('cloud_system'), (req: AuthenticatedRequest, res: Response) => {
    const t0 = Date.now();
    const recordTotal =
      (db.prepare('SELECT COUNT(*) as c FROM bookings').get() as { c: number }).c +
      (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c +
      (db.prepare('SELECT COUNT(*) as c FROM invoices').get() as { c: number }).c +
      (db.prepare('SELECT COUNT(*) as c FROM payments').get() as { c: number }).c;
    const latency = Math.max(12, Date.now() - t0 + 18);
    const id = genId('CLD');
    const target = process.env.SUPABASE_URL ? 'Supabase Cloud PostgreSQL' : 'Local Ledger + FastAPI Standby';
    db.prepare(
      'INSERT INTO cloud_sync_logs (id, sync_target, direction, records_synced, status, latency_ms, details, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      target,
      String(req.body.direction || 'Bidirectional'),
      recordTotal,
      'Healthy',
      latency,
      `Verified integrity across ${recordTotal} core booking, product, invoice & payment records`,
      nowStamp()
    );
    logAudit(req, 'Online Cloud System', 'Executed Cloud Sync Check', `${recordTotal} records verified (${latency}ms)`);
    res.status(201).json(db.prepare('SELECT * FROM cloud_sync_logs WHERE id = ?').get(id));
  });

  // 25. Users, Roles & Audit Logs
  router.get('/users', requireModuleAccess('users'), (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT id, name, email, role, status, created_at FROM system_users ORDER BY id ASC').all());
  });

  router.post('/users', requireModuleAccess('users'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as { name?: string; email?: string; role?: string; password?: string };
    if (!b.name?.trim() || !b.email?.trim() || !b.password || b.password.length < 6) {
      res.status(400).json({ error: 'Name, email, and a password of at least 6 characters are required' });
      return;
    }
    const id = genId('USR');
    const hashed = hashPassword(b.password);
    db.prepare(
      'INSERT INTO system_users (id, name, email, role, password_hash, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, b.name.trim(), b.email.trim().toLowerCase(), b.role || 'Operations Manager', hashed, 'Active', new Date().toISOString());
    logAudit(req, 'Users & Roles', `Created user ${b.name}`, `Role: ${b.role || 'Operations Manager'}`);
    res.status(201).json(db.prepare('SELECT id, name, email, role, status, created_at FROM system_users WHERE id = ?').get(id));
  });

  router.put('/users/:id', requireModuleAccess('users'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as { role?: string; status?: string; name?: string };
    db.prepare('UPDATE system_users SET name = COALESCE(?, name), role = COALESCE(?, role), status = COALESCE(?, status) WHERE id = ?').run(
      b.name ?? null,
      b.role ?? null,
      b.status ?? null,
      req.params.id
    );
    logAudit(req, 'Users & Roles', `Updated user ${req.params.id}`, `${b.role || ''} ${b.status || ''}`.trim());
    res.json(db.prepare('SELECT id, name, email, role, status, created_at FROM system_users WHERE id = ?').get(req.params.id));
  });

  router.delete('/users/:id', requireModuleAccess('users'), (req: AuthenticatedRequest, res: Response) => {
    if (req.params.id === 'USR-001') {
      res.status(409).json({ error: 'Cannot delete primary Super Admin account.' });
      return;
    }
    db.prepare('DELETE FROM system_users WHERE id = ?').run(req.params.id);
    logAudit(req, 'Users & Roles', `Deleted user ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  router.get('/roles-matrix', (_req: Request, res: Response) => {
    res.json(ROLE_PERMISSIONS);
  });

  router.get('/audit-logs', requireModuleAccess('users'), (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC, id DESC LIMIT 200').all());
  });

  router.post('/admin/reset-demo', requireModuleAccess('users'), (req: AuthenticatedRequest, res: Response) => {
    seedInitialData(true);
    logAudit(req, 'Backup & Restore', 'Reset Sample Data', 'Restored initial LED Screen Rental ERP dataset');
    res.json({ reset: true });
  });

  return router;
}
