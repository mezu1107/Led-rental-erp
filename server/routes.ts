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
      // ignore rollback error
    }
    throw err;
  }
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Health
  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'LumenForge LED Manufacturing ERP API', timestamp: new Date().toISOString() });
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
      ).run(genId('AUD'), nowStamp(), user.name, user.role, 'Security', 'Claimed Super Admin Workspace', `Initialized credentials for ${user.email}`);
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

  // 1. Dashboard Overview
  router.get('/dashboard', (_req: Request, res: Response) => {
    const totalProducts = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
    const totalRawMaterials = (db.prepare('SELECT COUNT(*) as c FROM raw_materials').get() as { c: number }).c;
    const availableStock = (db.prepare('SELECT COALESCE(SUM(finished_stock), 0) as s FROM products').get() as { s: number }).s;
    const lowStockProducts = db.prepare('SELECT id, sku, name, finished_stock as qty, reorder_level as reorder FROM products WHERE finished_stock <= reorder_level').all() as Array<{ id: string; sku: string; name: string; qty: number; reorder: number }>;
    const lowStockMaterials = db.prepare('SELECT id, sku, name, qty_on_hand as qty, reorder_level as reorder, unit FROM raw_materials WHERE qty_on_hand <= reorder_level').all() as Array<{ id: string; sku: string; name: string; qty: number; reorder: number; unit: string }>;
    const totalSuppliers = (db.prepare('SELECT COUNT(*) as c FROM suppliers').get() as { c: number }).c;
    const totalCustomers = (db.prepare('SELECT COUNT(*) as c FROM customers').get() as { c: number }).c;
    const activePurchaseOrders = (db.prepare("SELECT COUNT(*) as c FROM purchase_orders WHERE status != 'Received' AND status != 'Cancelled'").get() as { c: number }).c;
    const pendingSalesOrders = (db.prepare("SELECT COUNT(*) as c FROM sales_orders WHERE status IN ('Draft', 'Confirmed', 'In Production')").get() as { c: number }).c;
    const productionOrders = (db.prepare('SELECT COUNT(*) as c FROM manufacturing_orders').get() as { c: number }).c;
    const completedManufacturingOrders = (db.prepare("SELECT COUNT(*) as c FROM manufacturing_orders WHERE status = 'Completed'").get() as { c: number }).c;
    const avgProgress = (db.prepare('SELECT COALESCE(ROUND(AVG(progress_pct)), 0) as p FROM work_orders').get() as { p: number }).p;

    const qcTotals = db.prepare('SELECT COALESCE(SUM(inspected_qty), 0) as inspected, COALESCE(SUM(passed_qty), 0) as passed, COALESCE(SUM(rejected_qty), 0) as rejected FROM qc_inspections').get() as { inspected: number; passed: number; rejected: number };
    const qcPassRate = qcTotals.inspected > 0 ? Number(((qcTotals.passed / qcTotals.inspected) * 100).toFixed(1)) : 100;
    const rejectedUnits = (db.prepare('SELECT COALESCE(SUM(qty), 0) as q FROM wastage_logs').get() as { q: number }).q;

    const invoiceRev = (db.prepare('SELECT COALESCE(SUM(total_amount), 0) as t FROM invoices').get() as { t: number }).t;
    const posRev = (db.prepare('SELECT COALESCE(SUM(total_amount), 0) as t FROM pos_sales').get() as { t: number }).t;
    const totalRevenue = invoiceRev + posRev;
    const totalExpenses = (db.prepare('SELECT COALESCE(SUM(amount), 0) as t FROM expenses').get() as { t: number }).t;
    const outstandingInvoices = (db.prepare("SELECT COUNT(*) as c FROM invoices WHERE status != 'Paid'").get() as { c: number }).c;
    const pendingPayments = (db.prepare('SELECT COALESCE(SUM(total_amount - paid_amount), 0) as due FROM invoices WHERE total_amount > paid_amount').get() as { due: number }).due;

    const topProducts = db.prepare(`
      SELECT p.name, p.pitch, p.finished_stock as stock,
        COALESCE(SUM(so.qty), 0) as soldQty,
        COALESCE(SUM(so.total_amount), 0) as salesRevenue
      FROM products p
      LEFT JOIN sales_orders so ON so.product_id = p.id
      GROUP BY p.id
      ORDER BY salesRevenue DESC, p.finished_stock DESC
      LIMIT 6
    `).all();

    const inventoryLevels = db.prepare(`
      SELECT sku, name, qty_on_hand as onHand, reorder_level as reorder
      FROM raw_materials
      ORDER BY qty_on_hand ASC
      LIMIT 8
    `).all();

    const recentOrders = db.prepare('SELECT * FROM sales_orders ORDER BY created_at DESC LIMIT 6').all();
    const recentMos = db.prepare('SELECT * FROM manufacturing_orders ORDER BY start_date DESC LIMIT 6').all();

    const monthlyTrend = [
      { month: 'Jul', revenue: Math.round(totalRevenue * 0.62), expenses: Math.round(totalExpenses * 0.78), outputUnits: 118 },
      { month: 'Aug', revenue: Math.round(totalRevenue * 0.71), expenses: Math.round(totalExpenses * 0.84), outputUnits: 134 },
      { month: 'Sep', revenue: Math.round(totalRevenue * 0.79), expenses: Math.round(totalExpenses * 0.88), outputUnits: 152 },
      { month: 'Oct', revenue: Math.round(totalRevenue * 0.88), expenses: Math.round(totalExpenses * 0.92), outputUnits: 168 },
      { month: 'Nov', revenue: Math.round(totalRevenue * 0.94), expenses: Math.round(totalExpenses * 0.97), outputUnits: 184 },
      { month: 'Dec', revenue: totalRevenue, expenses: totalExpenses, outputUnits: availableStock },
    ];

    res.json({
      kpis: {
        totalProducts,
        totalRawMaterials,
        availableStock,
        lowStockAlerts: lowStockProducts.length + lowStockMaterials.length,
        totalSuppliers,
        totalCustomers,
        activePurchaseOrders,
        pendingSalesOrders,
        productionOrders,
        productionProgress: avgProgress,
        completedManufacturingOrders,
        qcPassRate,
        rejectedUnits,
        totalRevenue,
        totalExpenses,
        outstandingInvoices,
        pendingPayments,
      },
      alerts: {
        lowStockProducts,
        lowStockMaterials,
      },
      charts: {
        monthlyTrend,
        topProducts,
        inventoryLevels,
        qcStats: [
          { label: 'QC Passed', value: qcTotals.passed },
          { label: 'Rejected / Rework', value: qcTotals.rejected },
        ],
      },
      recentOrders,
      recentMos,
    });
  });

  // 2. Categories & Variants
  router.get('/categories', (_req: Request, res: Response) => {
    const rows = db.prepare(`
      SELECT c.*, COUNT(p.id) as product_count
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id
      GROUP BY c.id
      ORDER BY c.id ASC
    `).all();
    res.json(rows);
  });

  router.post('/categories', requireModuleAccess('categories'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, string>;
    if (!b.name?.trim()) {
      res.status(400).json({ error: 'Category name is required' });
      return;
    }
    const id = genId('CAT');
    db.prepare(
      'INSERT INTO categories (id, name, pitch_range, ip_rating, driver_ic, cabinet_standard, description, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, b.name.trim(), b.pitch_range || 'P2.5', b.ip_rating || 'IP30', b.driver_ic || 'MBI5252', b.cabinet_standard || '500×500mm', b.description || '', b.status || 'Active');
    logAudit(req, 'Categories', `Created category ${id}`, b.name.trim());
    res.status(201).json(db.prepare('SELECT * FROM categories WHERE id = ?').get(id));
  });

  router.put('/categories/:id', requireModuleAccess('categories'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const b = req.body as Record<string, string>;
    const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Category not found' });
      return;
    }
    db.prepare(
      'UPDATE categories SET name = ?, pitch_range = ?, ip_rating = ?, driver_ic = ?, cabinet_standard = ?, description = ?, status = ? WHERE id = ?'
    ).run(b.name, b.pitch_range, b.ip_rating, b.driver_ic, b.cabinet_standard, b.description || '', b.status || 'Active', id);
    db.prepare('UPDATE products SET category_name = ? WHERE category_id = ?').run(b.name, id);
    logAudit(req, 'Categories', `Updated category ${id}`, b.name);
    res.json(db.prepare('SELECT * FROM categories WHERE id = ?').get(id));
  });

  router.delete('/categories/:id', requireModuleAccess('categories'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const linked = (db.prepare('SELECT COUNT(*) as c FROM products WHERE category_id = ?').get(id) as { c: number }).c;
    if (linked > 0) {
      res.status(409).json({ error: `Cannot delete category linked to ${linked} LED products.` });
      return;
    }
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    logAudit(req, 'Categories', `Deleted category ${id}`, 'Removed');
    res.json({ deleted: id });
  });

  // 3. LED Products
  router.get('/products', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM products ORDER BY id ASC').all());
  });

  router.post('/products', requireModuleAccess('products'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b.name || '').trim() || !String(b.sku || '').trim()) {
      res.status(400).json({ error: 'SKU and Product Name are required' });
      return;
    }
    const cat = db.prepare('SELECT name FROM categories WHERE id = ?').get(String(b.category_id || '')) as { name: string } | undefined;
    const id = genId('PRD');
    const stock = Math.max(0, Number(b.finished_stock) || 0);
    const reorder = Math.max(1, Number(b.reorder_level) || 20);
    const status = stock <= reorder ? 'Low Stock' : String(b.status || 'Active');
    db.prepare(
      'INSERT INTO products (id, sku, name, category_id, category_name, pitch, brightness_nits, refresh_rate_hz, resolution, cabinet_size, unit_price, manufacturing_cost, finished_stock, reorder_level, status, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      String(b.sku).trim().toUpperCase(),
      String(b.name).trim(),
      String(b.category_id || 'CAT-01'),
      cat?.name || String(b.category_name || 'Indoor Fine-Pitch Series'),
      String(b.pitch || 'P2.5'),
      Number(b.brightness_nits) || 1100,
      Number(b.refresh_rate_hz) || 3840,
      String(b.resolution || '200×200 px'),
      String(b.cabinet_size || '500×500mm'),
      Number(b.unit_price) || 0,
      Number(b.manufacturing_cost) || 0,
      stock,
      reorder,
      status,
      String(b.image_url || '/src/assets/images/led_cabinet_p25_1796220589715.jpg')
    );
    logAudit(req, 'LED Products', `Created product ${id}`, String(b.name));
    res.status(201).json(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
  });

  router.put('/products/:id', requireModuleAccess('products'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const cat = db.prepare('SELECT name FROM categories WHERE id = ?').get(String(b.category_id || existing.category_id)) as { name: string } | undefined;
    const stock = Number(b.finished_stock ?? existing.finished_stock);
    const reorder = Number(b.reorder_level ?? existing.reorder_level);
    const nextStatus = stock <= reorder ? 'Low Stock' : String(b.status || 'Active');
    db.prepare(
      'UPDATE products SET sku = ?, name = ?, category_id = ?, category_name = ?, pitch = ?, brightness_nits = ?, refresh_rate_hz = ?, resolution = ?, cabinet_size = ?, unit_price = ?, manufacturing_cost = ?, finished_stock = ?, reorder_level = ?, status = ? WHERE id = ?'
    ).run(
      String(b.sku ?? existing.sku),
      String(b.name ?? existing.name),
      String(b.category_id ?? existing.category_id),
      cat?.name || String(existing.category_name),
      String(b.pitch ?? existing.pitch),
      Number(b.brightness_nits ?? existing.brightness_nits),
      Number(b.refresh_rate_hz ?? existing.refresh_rate_hz),
      String(b.resolution ?? existing.resolution),
      String(b.cabinet_size ?? existing.cabinet_size),
      Number(b.unit_price ?? existing.unit_price),
      Number(b.manufacturing_cost ?? existing.manufacturing_cost),
      stock,
      reorder,
      nextStatus,
      id
    );
    logAudit(req, 'LED Products', `Updated product ${id}`, String(b.name ?? existing.name));
    res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
  });

  router.delete('/products/:id', requireModuleAccess('products'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const moCount = (db.prepare('SELECT COUNT(*) as c FROM manufacturing_orders WHERE product_id = ?').get(id) as { c: number }).c;
    const soCount = (db.prepare('SELECT COUNT(*) as c FROM sales_orders WHERE product_id = ?').get(id) as { c: number }).c;
    if (moCount > 0 || soCount > 0) {
      res.status(409).json({ error: `Cannot delete product referenced by ${moCount} MOs and ${soCount} Sales Orders.` });
      return;
    }
    db.prepare('DELETE FROM bom_items WHERE product_id = ?').run(id);
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    logAudit(req, 'LED Products', `Deleted product ${id}`, 'Removed');
    res.json({ deleted: id });
  });

  // 4. Raw Materials
  router.get('/raw-materials', (_req: Request, res: Response) => {
    res.json(db.prepare(`
      SELECT rm.*, s.name as supplier_name
      FROM raw_materials rm
      LEFT JOIN suppliers s ON s.id = rm.supplier_id
      ORDER BY rm.id ASC
    `).all());
  });

  router.post('/raw-materials', requireModuleAccess('raw_materials'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b.name || '').trim() || !String(b.sku || '').trim()) {
      res.status(400).json({ error: 'SKU and Material Name are required' });
      return;
    }
    const id = genId('RM');
    const qty = Math.max(0, Number(b.qty_on_hand) || 0);
    const reorder = Math.max(1, Number(b.reorder_level) || 25);
    const status = qty <= reorder ? 'Low Stock' : 'In Stock';
    db.prepare(
      'INSERT INTO raw_materials (id, sku, name, category, unit, qty_on_hand, reorder_level, unit_cost, warehouse_bin, supplier_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, String(b.sku).trim().toUpperCase(), String(b.name).trim(), String(b.category || 'LED Diodes'), String(b.unit || 'pcs'), qty, reorder, Number(b.unit_cost) || 0, String(b.warehouse_bin || 'BIN-A01'), String(b.supplier_id || ''), status);
    logAudit(req, 'Raw Materials', `Created raw material ${id}`, String(b.name));
    res.status(201).json(db.prepare('SELECT * FROM raw_materials WHERE id = ?').get(id));
  });

  router.put('/raw-materials/:id', requireModuleAccess('raw_materials'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const existing = db.prepare('SELECT * FROM raw_materials WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Raw material not found' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const qty = Math.max(0, Number(b.qty_on_hand ?? existing.qty_on_hand));
    const reorder = Math.max(1, Number(b.reorder_level ?? existing.reorder_level));
    const status = qty <= reorder ? 'Low Stock' : 'In Stock';
    db.prepare(
      'UPDATE raw_materials SET sku = ?, name = ?, category = ?, unit = ?, qty_on_hand = ?, reorder_level = ?, unit_cost = ?, warehouse_bin = ?, supplier_id = ?, status = ? WHERE id = ?'
    ).run(String(b.sku ?? existing.sku), String(b.name ?? existing.name), String(b.category ?? existing.category), String(b.unit ?? existing.unit), qty, reorder, Number(b.unit_cost ?? existing.unit_cost), String(b.warehouse_bin ?? existing.warehouse_bin), String(b.supplier_id ?? existing.supplier_id), status, id);
    logAudit(req, 'Raw Materials', `Updated raw material ${id}`, `${qty} ${String(b.unit ?? existing.unit)}`);
    res.json(db.prepare('SELECT * FROM raw_materials WHERE id = ?').get(id));
  });

  router.delete('/raw-materials/:id', requireModuleAccess('raw_materials'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const bomCount = (db.prepare('SELECT COUNT(*) as c FROM bom_items WHERE raw_material_id = ?').get(id) as { c: number }).c;
    if (bomCount > 0) {
      res.status(409).json({ error: `Cannot delete raw material used in ${bomCount} BOM recipe lines.` });
      return;
    }
    db.prepare('DELETE FROM raw_materials WHERE id = ?').run(id);
    logAudit(req, 'Raw Materials', `Deleted raw material ${id}`, 'Removed');
    res.json({ deleted: id });
  });

  // 5. Bill of Materials (BOM)
  router.get('/bom', (_req: Request, res: Response) => {
    const rows = db.prepare(`
      SELECT b.*, p.name as product_name, p.sku as product_sku, p.pitch,
        rm.name as material_name, rm.sku as material_sku, rm.unit, rm.unit_cost, rm.qty_on_hand
      FROM bom_items b
      JOIN products p ON p.id = b.product_id
      JOIN raw_materials rm ON rm.id = b.raw_material_id
      ORDER BY p.name ASC, rm.name ASC
    `).all();
    res.json(rows);
  });

  router.post('/bom', requireModuleAccess('bom'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('BOM');
    db.prepare(
      'INSERT INTO bom_items (id, product_id, raw_material_id, qty_per_unit, scrap_factor_pct, notes) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, String(b.product_id), String(b.raw_material_id), Number(b.qty_per_unit) || 1, Number(b.scrap_factor_pct) || 0, String(b.notes || ''));
    logAudit(req, 'BOM', `Added BOM line ${id}`, `Product ${String(b.product_id)} <- Material ${String(b.raw_material_id)}`);
    res.status(201).json(db.prepare('SELECT * FROM bom_items WHERE id = ?').get(id));
  });

  router.put('/bom/:id', requireModuleAccess('bom'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE bom_items SET product_id = ?, raw_material_id = ?, qty_per_unit = ?, scrap_factor_pct = ?, notes = ? WHERE id = ?'
    ).run(String(b.product_id), String(b.raw_material_id), Number(b.qty_per_unit) || 1, Number(b.scrap_factor_pct) || 0, String(b.notes || ''), id);
    logAudit(req, 'BOM', `Updated BOM line ${id}`, `Qty ${Number(b.qty_per_unit)}`);
    res.json(db.prepare('SELECT * FROM bom_items WHERE id = ?').get(id));
  });

  router.delete('/bom/:id', requireModuleAccess('bom'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM bom_items WHERE id = ?').run(req.params.id);
    logAudit(req, 'BOM', `Deleted BOM line ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 6. Workstations
  router.get('/workstations', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM workstations ORDER BY code ASC').all());
  });

  router.post('/workstations', requireModuleAccess('workstations'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('WS');
    db.prepare(
      'INSERT INTO workstations (id, code, name, stage_type, capacity_per_day, supervisor, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, String(b.code || id).toUpperCase(), String(b.name), String(b.stage_type || 'SMT Assembly'), Number(b.capacity_per_day) || 50, String(b.supervisor || 'Unassigned'), String(b.status || 'Operational'));
    logAudit(req, 'Workstations', `Created workstation ${id}`, String(b.name));
    res.status(201).json(db.prepare('SELECT * FROM workstations WHERE id = ?').get(id));
  });

  router.put('/workstations/:id', requireModuleAccess('workstations'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE workstations SET code = ?, name = ?, stage_type = ?, capacity_per_day = ?, supervisor = ?, status = ? WHERE id = ?'
    ).run(String(b.code), String(b.name), String(b.stage_type), Number(b.capacity_per_day) || 50, String(b.supervisor), String(b.status || 'Operational'), req.params.id);
    logAudit(req, 'Workstations', `Updated workstation ${req.params.id}`, String(b.status));
    res.json(db.prepare('SELECT * FROM workstations WHERE id = ?').get(req.params.id));
  });

  router.delete('/workstations/:id', requireModuleAccess('workstations'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM workstations WHERE id = ?').run(req.params.id);
    logAudit(req, 'Workstations', `Deleted workstation ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 7. Manufacturing Orders (interconnected BOM material consumption + Work Order generation)
  router.get('/manufacturing-orders', (_req: Request, res: Response) => {
    res.json(db.prepare(`
      SELECT m.*, w.name as workstation_name
      FROM manufacturing_orders m
      LEFT JOIN workstations w ON w.id = m.workstation_id
      ORDER BY m.start_date DESC, m.id DESC
    `).all());
  });

  router.post('/manufacturing-orders', requireModuleAccess('manufacturing'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const product = db.prepare('SELECT id, name FROM products WHERE id = ?').get(String(b.product_id)) as { id: string; name: string } | undefined;
    if (!product) {
      res.status(400).json({ error: 'Select a valid LED product' });
      return;
    }
    const id = genId('MO');
    const moNumber = `MO-2026-${Math.floor(200 + Math.random() * 799)}`;
    const qty = Math.max(1, Number(b.quantity) || 10);
    db.prepare(
      'INSERT INTO manufacturing_orders (id, mo_number, product_id, product_name, quantity, completed_qty, rejected_qty, workstation_id, priority, start_date, due_date, status, materials_consumed, notes) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, 0, ?)'
    ).run(id, moNumber, product.id, product.name, qty, String(b.workstation_id || 'WS-01'), String(b.priority || 'Normal'), String(b.start_date || todayIso()), String(b.due_date || todayIso()), 'Planned', String(b.notes || ''));
    logAudit(req, 'Manufacturing Orders', `Created ${moNumber}`, `${qty} × ${product.name}`);
    res.status(201).json(db.prepare('SELECT * FROM manufacturing_orders WHERE id = ?').get(id));
  });

  router.post('/manufacturing-orders/:id/start', requireModuleAccess('manufacturing'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = runTx(() => {
        const mo = db.prepare('SELECT * FROM manufacturing_orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
        if (!mo) throw new Error('Manufacturing Order not found');
        if (Number(mo.materials_consumed) === 0) {
          const bomRows = db.prepare(`
            SELECT b.raw_material_id, b.qty_per_unit, rm.name, rm.qty_on_hand, rm.reorder_level
            FROM bom_items b
            JOIN raw_materials rm ON rm.id = b.raw_material_id
            WHERE b.product_id = ?
          `).all(String(mo.product_id)) as Array<{ raw_material_id: string; qty_per_unit: number; name: string; qty_on_hand: number; reorder_level: number }>;

          for (const line of bomRows) {
            const needed = line.qty_per_unit * Number(mo.quantity);
            if (line.qty_on_hand < needed) {
              throw new Error(`Insufficient raw material '${line.name}': need ${needed}, available ${line.qty_on_hand}`);
            }
          }

          for (const line of bomRows) {
            const needed = line.qty_per_unit * Number(mo.quantity);
            const nextBal = line.qty_on_hand - needed;
            const nextStatus = nextBal <= line.reorder_level ? 'Low Stock' : 'In Stock';
            db.prepare('UPDATE raw_materials SET qty_on_hand = ?, status = ? WHERE id = ?').run(nextBal, nextStatus, line.raw_material_id);
            db.prepare(
              'INSERT INTO stock_movements (id, movement_date, ref_code, item_type, item_id, item_name, movement_type, qty, balance_after, actor, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).run(genId('MOV'), todayIso(), String(mo.mo_number), 'Raw Material', line.raw_material_id, line.name, 'CONSUMPTION', needed, nextBal, req.user?.name || 'Production', `BOM issue for ${String(mo.mo_number)}`);
          }

          // Auto-create initial SMT work order if none exists
          const woCount = (db.prepare('SELECT COUNT(*) as c FROM work_orders WHERE mo_id = ?').get(req.params.id) as { c: number }).c;
          if (woCount === 0) {
            const ws = db.prepare('SELECT id, name, supervisor FROM workstations WHERE id = ?').get(String(mo.workstation_id || 'WS-01')) as { id: string; name: string; supervisor: string } | undefined;
            db.prepare(
              'INSERT INTO work_orders (id, wo_number, mo_id, mo_number, stage_name, workstation_id, workstation_name, assigned_operator, target_qty, completed_qty, progress_pct, status, started_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 15, ?, ?, ?)'
            ).run(genId('WO'), `WO-${Math.floor(8900 + Math.random() * 900)}`, String(mo.id), String(mo.mo_number), 'SMT Assembly', ws?.id || 'WS-01', ws?.name || 'SMT Line A', ws?.supervisor || 'Usman Tariq', Number(mo.quantity), 'Active', nowStamp(), '');
          }
        }
        db.prepare("UPDATE manufacturing_orders SET status = 'In Progress', materials_consumed = 1 WHERE id = ?").run(req.params.id);
        logAudit(req, 'Manufacturing Orders', `Started ${String(mo.mo_number)}`, 'BOM raw materials deducted & production started');
        return db.prepare('SELECT * FROM manufacturing_orders WHERE id = ?').get(req.params.id);
      });
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to start manufacturing order' });
    }
  });

  router.put('/manufacturing-orders/:id', requireModuleAccess('manufacturing'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const existing = db.prepare('SELECT * FROM manufacturing_orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Manufacturing order not found' });
      return;
    }
    db.prepare(
      'UPDATE manufacturing_orders SET quantity = ?, workstation_id = ?, priority = ?, start_date = ?, due_date = ?, status = ?, notes = ? WHERE id = ?'
    ).run(Number(b.quantity ?? existing.quantity), String(b.workstation_id ?? existing.workstation_id), String(b.priority ?? existing.priority), String(b.start_date ?? existing.start_date), String(b.due_date ?? existing.due_date), String(b.status ?? existing.status), String(b.notes ?? existing.notes), req.params.id);
    logAudit(req, 'Manufacturing Orders', `Updated ${String(existing.mo_number)}`, `Status: ${String(b.status ?? existing.status)}`);
    res.json(db.prepare('SELECT * FROM manufacturing_orders WHERE id = ?').get(req.params.id));
  });

  router.delete('/manufacturing-orders/:id', requireModuleAccess('manufacturing'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM work_orders WHERE mo_id = ?').run(req.params.id);
    db.prepare('DELETE FROM manufacturing_orders WHERE id = ?').run(req.params.id);
    logAudit(req, 'Manufacturing Orders', `Deleted MO ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 8. Work Orders & Production Stages
  router.get('/work-orders', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM work_orders ORDER BY id DESC').all());
  });

  router.post('/work-orders', requireModuleAccess('work_orders'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const mo = db.prepare('SELECT id, mo_number, quantity FROM manufacturing_orders WHERE id = ?').get(String(b.mo_id)) as { id: string; mo_number: string; quantity: number } | undefined;
    const ws = db.prepare('SELECT id, name FROM workstations WHERE id = ?').get(String(b.workstation_id)) as { id: string; name: string } | undefined;
    if (!mo || !ws) {
      res.status(400).json({ error: 'Valid Manufacturing Order and Workstation required' });
      return;
    }
    const id = genId('WO');
    const woNumber = `WO-${Math.floor(8900 + Math.random() * 999)}`;
    const target = Number(b.target_qty || mo.quantity);
    const done = Math.min(target, Number(b.completed_qty || 0));
    const pct = target > 0 ? Math.round((done / target) * 100) : 0;
    db.prepare(
      'INSERT INTO work_orders (id, wo_number, mo_id, mo_number, stage_name, workstation_id, workstation_name, assigned_operator, target_qty, completed_qty, progress_pct, status, started_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, woNumber, mo.id, mo.mo_number, String(b.stage_name || 'SMT Assembly'), ws.id, ws.name, String(b.assigned_operator || 'Usman Tariq'), target, done, pct, String(b.status || 'Active'), nowStamp(), '');
    logAudit(req, 'Work Orders', `Created ${woNumber}`, `${String(b.stage_name)} on ${ws.name}`);
    res.status(201).json(db.prepare('SELECT * FROM work_orders WHERE id = ?').get(id));
  });

  router.put('/work-orders/:id', requireModuleAccess('work_orders'), (req: AuthenticatedRequest, res: Response) => {
    const existing = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Work order not found' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const target = Number(b.target_qty ?? existing.target_qty);
    const done = Math.min(target, Math.max(0, Number(b.completed_qty ?? existing.completed_qty)));
    const pct = target > 0 ? Math.round((done / target) * 100) : 0;
    const status = String(b.status ?? (pct >= 100 ? 'Completed' : 'Active'));
    const completedAt = status === 'Completed' ? nowStamp() : String(existing.completed_at || '');
    db.prepare(
      'UPDATE work_orders SET stage_name = ?, assigned_operator = ?, target_qty = ?, completed_qty = ?, progress_pct = ?, status = ?, completed_at = ? WHERE id = ?'
    ).run(String(b.stage_name ?? existing.stage_name), String(b.assigned_operator ?? existing.assigned_operator), target, done, pct, status, completedAt, req.params.id);

    if (status === 'Completed' && String(b.stage_name ?? existing.stage_name).toLowerCase().includes('aging')) {
      db.prepare("UPDATE manufacturing_orders SET status = 'QC Pending' WHERE id = ? AND status = 'In Progress'").run(String(existing.mo_id));
    }
    logAudit(req, 'Work Orders', `Updated ${String(existing.wo_number)}`, `${pct}% (${status})`);
    res.json(db.prepare('SELECT * FROM work_orders WHERE id = ?').get(req.params.id));
  });

  router.delete('/work-orders/:id', requireModuleAccess('work_orders'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM work_orders WHERE id = ?').run(req.params.id);
    logAudit(req, 'Work Orders', `Deleted work order ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 9. Quality Control & Inspection (updates finished stock + MO + auto-creates wastage)
  router.get('/quality-control', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM qc_inspections ORDER BY inspected_at DESC').all());
  });

  router.post('/quality-control', requireModuleAccess('quality'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const created = runTx(() => {
        const b = req.body as Record<string, unknown>;
        const mo = db.prepare('SELECT * FROM manufacturing_orders WHERE id = ?').get(String(b.mo_id)) as Record<string, unknown> | undefined;
        if (!mo) throw new Error('Select a valid Manufacturing Order');
        const passed = Math.max(0, Number(b.passed_qty) || 0);
        const rejected = Math.max(0, Number(b.rejected_qty) || 0);
        const inspected = Math.max(passed + rejected, Number(b.inspected_qty) || 0);
        const id = genId('QC');
        const qcNumber = `QC-2026-${Math.floor(420 + Math.random() * 550)}`;
        const qcStatus = rejected === 0 ? 'Passed' : passed > 0 ? 'Passed with Notes' : 'Failed';

        db.prepare(
          'INSERT INTO qc_inspections (id, qc_number, mo_id, mo_number, product_id, product_name, inspector, inspected_qty, passed_qty, rejected_qty, dead_pixel_pass, color_uniformity_pass, burn_in_72h_pass, ip_seal_pass, status, notes, inspected_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(
          id,
          qcNumber,
          String(mo.id),
          String(mo.mo_number),
          String(mo.product_id),
          String(mo.product_name),
          String(b.inspector || req.user?.name || 'Ayesha Siddiqui'),
          inspected,
          passed,
          rejected,
          b.dead_pixel_pass === false ? 0 : 1,
          b.color_uniformity_pass === false ? 0 : 1,
          b.burn_in_72h_pass === false ? 0 : 1,
          b.ip_seal_pass === false ? 0 : 1,
          qcStatus,
          String(b.notes || ''),
          nowStamp()
        );

        if (passed > 0) {
          const prod = db.prepare('SELECT finished_stock, reorder_level, manufacturing_cost FROM products WHERE id = ?').get(String(mo.product_id)) as { finished_stock: number; reorder_level: number; manufacturing_cost: number };
          const nextStock = prod.finished_stock + passed;
          const prodStatus = nextStock <= prod.reorder_level ? 'Low Stock' : 'Active';
          db.prepare('UPDATE products SET finished_stock = ?, status = ? WHERE id = ?').run(nextStock, prodStatus, String(mo.product_id));
          db.prepare(
            'INSERT INTO stock_movements (id, movement_date, ref_code, item_type, item_id, item_name, movement_type, qty, balance_after, actor, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).run(genId('MOV'), todayIso(), qcNumber, 'Finished Good', String(mo.product_id), String(mo.product_name), 'PRODUCTION_IN', passed, nextStock, String(b.inspector || 'QC'), `QC pass release from ${String(mo.mo_number)}`);
        }

        const nextMoDone = Number(mo.completed_qty) + passed;
        const nextMoRej = Number(mo.rejected_qty) + rejected;
        const nextMoStatus = nextMoDone + nextMoRej >= Number(mo.quantity) ? 'Completed' : 'In Progress';
        db.prepare('UPDATE manufacturing_orders SET completed_qty = ?, rejected_qty = ?, status = ? WHERE id = ?').run(nextMoDone, nextMoRej, nextMoStatus, String(mo.id));

        if (rejected > 0) {
          const prod = db.prepare('SELECT manufacturing_cost FROM products WHERE id = ?').get(String(mo.product_id)) as { manufacturing_cost: number };
          const estLoss = Math.round(rejected * (prod?.manufacturing_cost || 15000) * 0.25);
          db.prepare(
            'INSERT INTO wastage_logs (id, ticket_number, item_name, source_type, source_ref, qty, defect_type, disposition, estimated_loss, reported_by, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).run(genId('WST'), `WST-${Math.floor(320 + Math.random() * 600)}`, String(mo.product_name), 'QC Inspection', qcNumber, rejected, String(b.defect_type || 'Dead Pixel / Calibration Fail'), 'Rework', estLoss, String(b.inspector || 'QC'), 'Open', todayIso());
        }

        logAudit(req, 'Quality Control', `Recorded ${qcNumber}`, `Passed ${passed}, Rejected ${rejected} on ${String(mo.mo_number)}`);
        return db.prepare('SELECT * FROM qc_inspections WHERE id = ?').get(id);
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to log QC inspection' });
    }
  });

  router.delete('/quality-control/:id', requireModuleAccess('quality'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM qc_inspections WHERE id = ?').run(req.params.id);
    logAudit(req, 'Quality Control', `Deleted QC record ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 10. Rejected Units & Wastage
  router.get('/wastage', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM wastage_logs ORDER BY created_at DESC, id DESC').all());
  });

  router.post('/wastage', requireModuleAccess('wastage'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('WST');
    const ticket = `WST-${Math.floor(350 + Math.random() * 600)}`;
    db.prepare(
      'INSERT INTO wastage_logs (id, ticket_number, item_name, source_type, source_ref, qty, defect_type, disposition, estimated_loss, reported_by, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, ticket, String(b.item_name), String(b.source_type || 'Production Line'), String(b.source_ref || 'MANUAL'), Math.max(1, Number(b.qty) || 1), String(b.defect_type || 'Dead LEDs'), String(b.disposition || 'Rework'), Number(b.estimated_loss) || 0, String(b.reported_by || req.user?.name || 'Operator'), String(b.status || 'Open'), todayIso());
    logAudit(req, 'Wastage', `Logged ${ticket}`, `${String(b.qty)} × ${String(b.item_name)}`);
    res.status(201).json(db.prepare('SELECT * FROM wastage_logs WHERE id = ?').get(id));
  });

  router.put('/wastage/:id', requireModuleAccess('wastage'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE wastage_logs SET disposition = ?, estimated_loss = ?, status = ?, defect_type = ? WHERE id = ?'
    ).run(String(b.disposition), Number(b.estimated_loss) || 0, String(b.status), String(b.defect_type), req.params.id);
    logAudit(req, 'Wastage', `Updated wastage ticket ${req.params.id}`, String(b.status));
    res.json(db.prepare('SELECT * FROM wastage_logs WHERE id = ?').get(req.params.id));
  });

  router.delete('/wastage/:id', requireModuleAccess('wastage'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM wastage_logs WHERE id = ?').run(req.params.id);
    logAudit(req, 'Wastage', `Deleted wastage ticket ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 11. Finished Goods Warehouse & Adjustments
  router.get('/warehouse', (_req: Request, res: Response) => {
    const products = db.prepare(`
      SELECT p.*,
        COALESCE((SELECT SUM(qty) FROM stock_movements sm WHERE sm.item_id = p.id AND sm.movement_type = 'PRODUCTION_IN'), 0) as produced_total,
        COALESCE((SELECT SUM(qty) FROM stock_movements sm WHERE sm.item_id = p.id AND sm.movement_type IN ('SALES_OUT', 'POS_OUT')), 0) as dispatched_total
      FROM products p
      ORDER BY p.id ASC
    `).all();
    res.json(products);
  });

  router.post('/warehouse/adjust', requireModuleAccess('warehouse'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = runTx(() => {
        const b = req.body as { item_type: 'Finished Good' | 'Raw Material'; item_id: string; adjustment_type: 'IN' | 'OUT'; qty: number; ref_code?: string; notes?: string };
        const qty = Math.max(1, Number(b.qty) || 0);
        if (b.item_type === 'Finished Good') {
          const p = db.prepare('SELECT * FROM products WHERE id = ?').get(b.item_id) as Record<string, unknown> | undefined;
          if (!p) throw new Error('Product not found');
          const next = b.adjustment_type === 'IN' ? Number(p.finished_stock) + qty : Math.max(0, Number(p.finished_stock) - qty);
          const status = next <= Number(p.reorder_level) ? 'Low Stock' : 'Active';
          db.prepare('UPDATE products SET finished_stock = ?, status = ? WHERE id = ?').run(next, status, b.item_id);
          db.prepare(
            'INSERT INTO stock_movements (id, movement_date, ref_code, item_type, item_id, item_name, movement_type, qty, balance_after, actor, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).run(genId('MOV'), todayIso(), b.ref_code || 'ADJ-WH', 'Finished Good', b.item_id, String(p.name), b.adjustment_type === 'IN' ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT', qty, next, req.user?.name || 'Warehouse', b.notes || 'Manual warehouse stock adjustment');
          return { balance: next };
        }
        const rm = db.prepare('SELECT * FROM raw_materials WHERE id = ?').get(b.item_id) as Record<string, unknown> | undefined;
        if (!rm) throw new Error('Raw material not found');
        const next = b.adjustment_type === 'IN' ? Number(rm.qty_on_hand) + qty : Math.max(0, Number(rm.qty_on_hand) - qty);
        const status = next <= Number(rm.reorder_level) ? 'Low Stock' : 'In Stock';
        db.prepare('UPDATE raw_materials SET qty_on_hand = ?, status = ? WHERE id = ?').run(next, status, b.item_id);
        db.prepare(
          'INSERT INTO stock_movements (id, movement_date, ref_code, item_type, item_id, item_name, movement_type, qty, balance_after, actor, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(genId('MOV'), todayIso(), b.ref_code || 'ADJ-RM', 'Raw Material', b.item_id, String(rm.name), b.adjustment_type === 'IN' ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT', qty, next, req.user?.name || 'Warehouse', b.notes || 'Manual raw material adjustment');
        return { balance: next };
      });
      logAudit(req, 'Warehouse', 'Stock Adjustment', `Adjusted ${String(req.body.item_id)} (${String(req.body.adjustment_type)} ${String(req.body.qty)})`);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Stock adjustment failed' });
    }
  });

  // 12. Stock Movements Ledger
  router.get('/stock-movements', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM stock_movements ORDER BY movement_date DESC, id DESC').all());
  });

  router.delete('/stock-movements/:id', requireModuleAccess('stock_movements'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM stock_movements WHERE id = ?').run(req.params.id);
    logAudit(req, 'Stock Movements', `Deleted movement ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 13. Suppliers & Purchase Orders (with GRN stock update)
  router.get('/suppliers', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM suppliers ORDER BY id ASC').all());
  });

  router.post('/suppliers', requireModuleAccess('suppliers'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('SUP');
    db.prepare(
      'INSERT INTO suppliers (id, name, contact_person, phone, email, category, rating, payable_balance, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, String(b.name), String(b.contact_person || ''), String(b.phone || ''), String(b.email || ''), String(b.category || 'Electronics'), Number(b.rating) || 4.5, Number(b.payable_balance) || 0, String(b.status || 'Active'));
    logAudit(req, 'Suppliers', `Created supplier ${id}`, String(b.name));
    res.status(201).json(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id));
  });

  router.put('/suppliers/:id', requireModuleAccess('suppliers'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE suppliers SET name = ?, contact_person = ?, phone = ?, email = ?, category = ?, rating = ?, payable_balance = ?, status = ? WHERE id = ?'
    ).run(String(b.name), String(b.contact_person), String(b.phone), String(b.email), String(b.category), Number(b.rating) || 4.5, Number(b.payable_balance) || 0, String(b.status || 'Active'), req.params.id);
    logAudit(req, 'Suppliers', `Updated supplier ${req.params.id}`, String(b.name));
    res.json(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(req.params.id));
  });

  router.delete('/suppliers/:id', requireModuleAccess('suppliers'), (req: AuthenticatedRequest, res: Response) => {
    const poCount = (db.prepare('SELECT COUNT(*) as c FROM purchase_orders WHERE supplier_id = ?').get(req.params.id) as { c: number }).c;
    if (poCount > 0) {
      res.status(409).json({ error: `Cannot delete supplier with ${poCount} purchase orders.` });
      return;
    }
    db.prepare('DELETE FROM suppliers WHERE id = ?').run(req.params.id);
    logAudit(req, 'Suppliers', `Deleted supplier ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  router.get('/purchase-orders', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM purchase_orders ORDER BY created_at DESC, id DESC').all());
  });

  router.post('/purchase-orders', requireModuleAccess('purchase_orders'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const sup = db.prepare('SELECT id, name FROM suppliers WHERE id = ?').get(String(b.supplier_id)) as { id: string; name: string } | undefined;
    const rm = db.prepare('SELECT id, name, unit_cost FROM raw_materials WHERE id = ?').get(String(b.raw_material_id)) as { id: string; name: string; unit_cost: number } | undefined;
    if (!sup || !rm) {
      res.status(400).json({ error: 'Valid Supplier and Raw Material required' });
      return;
    }
    const qty = Math.max(1, Number(b.qty) || 1);
    const unitCost = Number(b.unit_cost ?? rm.unit_cost);
    const total = qty * unitCost;
    const id = genId('PO');
    const poNumber = `PO-2026-${Math.floor(220 + Math.random() * 700)}`;
    db.prepare(
      'INSERT INTO purchase_orders (id, po_number, supplier_id, supplier_name, raw_material_id, raw_material_name, qty, unit_cost, total_amount, expected_date, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, poNumber, sup.id, sup.name, rm.id, rm.name, qty, unitCost, total, String(b.expected_date || todayIso()), 'Ordered', todayIso());
    logAudit(req, 'Purchase Orders', `Issued ${poNumber}`, `${qty} × ${rm.name} from ${sup.name}`);
    res.status(201).json(db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(id));
  });

  router.post('/purchase-orders/:id/receive', requireModuleAccess('purchase_orders'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = runTx(() => {
        const po = db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
        if (!po) throw new Error('Purchase order not found');
        if (po.status === 'Received') throw new Error('Purchase order already received');
        const rm = db.prepare('SELECT * FROM raw_materials WHERE id = ?').get(String(po.raw_material_id)) as Record<string, unknown> | undefined;
        if (rm) {
          const nextQty = Number(rm.qty_on_hand) + Number(po.qty);
          const nextStatus = nextQty <= Number(rm.reorder_level) ? 'Low Stock' : 'In Stock';
          db.prepare('UPDATE raw_materials SET qty_on_hand = ?, status = ? WHERE id = ?').run(nextQty, nextStatus, String(rm.id));
          db.prepare(
            'INSERT INTO stock_movements (id, movement_date, ref_code, item_type, item_id, item_name, movement_type, qty, balance_after, actor, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).run(genId('MOV'), todayIso(), String(po.po_number), 'Raw Material', String(rm.id), String(rm.name), 'PURCHASE_IN', Number(po.qty), nextQty, req.user?.name || 'Warehouse', `GRN received from ${String(po.supplier_name)}`);
        }
        db.prepare('UPDATE suppliers SET payable_balance = payable_balance + ? WHERE id = ?').run(Number(po.total_amount), String(po.supplier_id));
        db.prepare("UPDATE purchase_orders SET status = 'Received' WHERE id = ?").run(req.params.id);
        logAudit(req, 'Purchase Orders', `GRN Received ${String(po.po_number)}`, `Added ${String(po.qty)} × ${String(po.raw_material_name)}`);
        return db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(req.params.id);
      });
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to receive PO' });
    }
  });

  router.delete('/purchase-orders/:id', requireModuleAccess('purchase_orders'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM purchase_orders WHERE id = ?').run(req.params.id);
    logAudit(req, 'Purchase Orders', `Deleted PO ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 14. Customers Directory
  router.get('/customers', (_req: Request, res: Response) => {
    res.json(db.prepare(`
      SELECT c.*, COUNT(so.id) as order_count
      FROM customers c
      LEFT JOIN sales_orders so ON so.customer_id = c.id
      GROUP BY c.id
      ORDER BY c.id ASC
    `).all());
  });

  router.post('/customers', requireModuleAccess('customers'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('CUS');
    db.prepare(
      'INSERT INTO customers (id, name, company_type, contact_person, phone, email, city, credit_limit, outstanding_balance, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, String(b.name), String(b.company_type || 'Corporate'), String(b.contact_person || ''), String(b.phone || ''), String(b.email || ''), String(b.city || ''), Number(b.credit_limit) || 1000000, Number(b.outstanding_balance) || 0, String(b.status || 'Active'));
    logAudit(req, 'Customers', `Created customer ${id}`, String(b.name));
    res.status(201).json(db.prepare('SELECT * FROM customers WHERE id = ?').get(id));
  });

  router.put('/customers/:id', requireModuleAccess('customers'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE customers SET name = ?, company_type = ?, contact_person = ?, phone = ?, email = ?, city = ?, credit_limit = ?, status = ? WHERE id = ?'
    ).run(String(b.name), String(b.company_type), String(b.contact_person), String(b.phone), String(b.email), String(b.city), Number(b.credit_limit) || 1000000, String(b.status || 'Active'), req.params.id);
    logAudit(req, 'Customers', `Updated customer ${req.params.id}`, String(b.name));
    res.json(db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id));
  });

  router.delete('/customers/:id', requireModuleAccess('customers'), (req: AuthenticatedRequest, res: Response) => {
    const soCount = (db.prepare('SELECT COUNT(*) as c FROM sales_orders WHERE customer_id = ?').get(req.params.id) as { c: number }).c;
    if (soCount > 0) {
      res.status(409).json({ error: `Cannot delete customer with ${soCount} sales orders.` });
      return;
    }
    db.prepare('DELETE FROM customers WHERE id = ?').run(req.params.id);
    logAudit(req, 'Customers', `Deleted customer ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 15. Quotations & Estimation
  router.get('/quotations', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM quotations ORDER BY id DESC').all());
  });

  router.post('/quotations', requireModuleAccess('quotations'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const cust = db.prepare('SELECT id, name FROM customers WHERE id = ?').get(String(b.customer_id)) as { id: string; name: string } | undefined;
    const prod = db.prepare('SELECT id, name, unit_price FROM products WHERE id = ?').get(String(b.product_id)) as { id: string; name: string; unit_price: number } | undefined;
    if (!cust || !prod) {
      res.status(400).json({ error: 'Valid customer and LED product required' });
      return;
    }
    const qty = Math.max(1, Number(b.qty) || 1);
    const unitPrice = Number(b.unit_price ?? prod.unit_price);
    const ctrl = Number(b.controller_fee) || 0;
    const inst = Number(b.installation_fee) || 0;
    const disc = Number(b.discount) || 0;
    const total = Math.max(0, qty * unitPrice + ctrl + inst - disc);
    const id = genId('QT');
    const quoteNum = `QT-2026-${Math.floor(720 + Math.random() * 250)}`;
    db.prepare(
      'INSERT INTO quotations (id, quote_number, customer_id, customer_name, product_id, product_name, qty, sq_ft, unit_price, controller_fee, installation_fee, discount, total_amount, valid_until, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, quoteNum, cust.id, cust.name, prod.id, prod.name, qty, Number(b.sq_ft) || Math.round(qty * 5.38), unitPrice, ctrl, inst, disc, total, String(b.valid_until || todayIso()), 'Sent', String(b.notes || ''));
    logAudit(req, 'Quotations', `Created ${quoteNum}`, `${cust.name} · ${qty} × ${prod.name}`);
    res.status(201).json(db.prepare('SELECT * FROM quotations WHERE id = ?').get(id));
  });

  router.post('/quotations/:id/convert', requireModuleAccess('quotations'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = runTx(() => {
        const qt = db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
        if (!qt) throw new Error('Quotation not found');
        if (qt.status === 'Converted') throw new Error('Quotation already converted');
        const soId = genId('SO');
        const soNum = `SO-2026-${Math.floor(520 + Math.random() * 400)}`;
        const prod = db.prepare('SELECT finished_stock FROM products WHERE id = ?').get(String(qt.product_id)) as { finished_stock: number } | undefined;
        const needsProduction = (prod?.finished_stock ?? 0) < Number(qt.qty);
        db.prepare(
          'INSERT INTO sales_orders (id, so_number, customer_id, customer_name, product_id, product_name, qty, unit_price, total_amount, delivery_date, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(soId, soNum, String(qt.customer_id), String(qt.customer_name), String(qt.product_id), String(qt.product_name), Number(qt.qty), Number(qt.unit_price), Number(qt.total_amount), String(qt.valid_until), needsProduction ? 'In Production' : 'Confirmed', `Converted from ${String(qt.quote_number)}`, todayIso());

        if (needsProduction) {
          const shortfall = Math.max(1, Number(qt.qty) - (prod?.finished_stock ?? 0));
          const moId = genId('MO');
          const moNum = `MO-2026-${Math.floor(200 + Math.random() * 799)}`;
          db.prepare(
            'INSERT INTO manufacturing_orders (id, mo_number, product_id, product_name, quantity, completed_qty, rejected_qty, workstation_id, priority, start_date, due_date, status, materials_consumed, notes) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, 0, ?)'
          ).run(moId, moNum, String(qt.product_id), String(qt.product_name), shortfall, 'WS-01', 'High', todayIso(), String(qt.valid_until), 'Planned', `Auto-planned for ${soNum}`);
        }
        db.prepare("UPDATE quotations SET status = 'Converted' WHERE id = ?").run(req.params.id);
        logAudit(req, 'Quotations', `Converted ${String(qt.quote_number)}`, `Created Sales Order ${soNum}`);
        return db.prepare('SELECT * FROM sales_orders WHERE id = ?').get(soId);
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to convert quotation' });
    }
  });

  router.delete('/quotations/:id', requireModuleAccess('quotations'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM quotations WHERE id = ?').run(req.params.id);
    logAudit(req, 'Quotations', `Deleted quotation ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 16. Sales Orders & Dispatch
  router.get('/sales-orders', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM sales_orders ORDER BY created_at DESC, id DESC').all());
  });

  router.post('/sales-orders', requireModuleAccess('sales_orders'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const cust = db.prepare('SELECT id, name FROM customers WHERE id = ?').get(String(b.customer_id)) as { id: string; name: string } | undefined;
    const prod = db.prepare('SELECT id, name, unit_price FROM products WHERE id = ?').get(String(b.product_id)) as { id: string; name: string; unit_price: number } | undefined;
    if (!cust || !prod) {
      res.status(400).json({ error: 'Valid customer and LED product required' });
      return;
    }
    const qty = Math.max(1, Number(b.qty) || 1);
    const unitPrice = Number(b.unit_price ?? prod.unit_price);
    const total = qty * unitPrice;
    const id = genId('SO');
    const soNum = `SO-2026-${Math.floor(520 + Math.random() * 400)}`;
    db.prepare(
      'INSERT INTO sales_orders (id, so_number, customer_id, customer_name, product_id, product_name, qty, unit_price, total_amount, delivery_date, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, soNum, cust.id, cust.name, prod.id, prod.name, qty, unitPrice, total, String(b.delivery_date || todayIso()), String(b.status || 'Confirmed'), String(b.notes || ''), todayIso());
    logAudit(req, 'Sales Orders', `Created ${soNum}`, `${qty} × ${prod.name} for ${cust.name}`);
    res.status(201).json(db.prepare('SELECT * FROM sales_orders WHERE id = ?').get(id));
  });

  router.post('/sales-orders/:id/dispatch', requireModuleAccess('sales_orders'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = runTx(() => {
        const so = db.prepare('SELECT * FROM sales_orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
        if (!so) throw new Error('Sales order not found');
        if (so.status === 'Dispatched' || so.status === 'Delivered') {
          throw new Error('Sales order has already been dispatched');
        }
        const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(String(so.product_id)) as Record<string, unknown> | undefined;
        if (!prod) throw new Error('Linked product not found');
        const stock = Number(prod.finished_stock);
        const qty = Number(so.qty);
        if (stock < qty) {
          throw new Error(`Insufficient finished stock for '${String(prod.name)}': need ${qty}, in warehouse ${stock}`);
        }
        const nextStock = stock - qty;
        const prodStatus = nextStock <= Number(prod.reorder_level) ? 'Low Stock' : 'Active';
        db.prepare('UPDATE products SET finished_stock = ?, status = ? WHERE id = ?').run(nextStock, prodStatus, String(prod.id));
        db.prepare(
          'INSERT INTO stock_movements (id, movement_date, ref_code, item_type, item_id, item_name, movement_type, qty, balance_after, actor, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(genId('MOV'), todayIso(), String(so.so_number), 'Finished Good', String(prod.id), String(prod.name), 'SALES_OUT', qty, nextStock, req.user?.name || 'Dispatch', `Dispatched to ${String(so.customer_name)}`);

        db.prepare("UPDATE sales_orders SET status = 'Dispatched' WHERE id = ?").run(req.params.id);

        // Auto-generate invoice if not already created
        const invExists = db.prepare('SELECT id FROM invoices WHERE so_id = ?').get(String(so.id));
        if (!invExists) {
          const invNum = `INV-2026-${Math.floor(910 + Math.random() * 800)}`;
          db.prepare(
            'INSERT INTO invoices (id, invoice_number, so_id, customer_id, customer_name, issue_date, due_date, total_amount, paid_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)'
          ).run(genId('INV'), invNum, String(so.id), String(so.customer_id), String(so.customer_name), todayIso(), String(so.delivery_date || todayIso()), Number(so.total_amount), 'Unpaid');
          db.prepare('UPDATE customers SET outstanding_balance = outstanding_balance + ? WHERE id = ?').run(Number(so.total_amount), String(so.customer_id));
        }

        logAudit(req, 'Sales Orders', `Dispatched ${String(so.so_number)}`, `Deducted ${qty} finished units & generated invoice`);
        return db.prepare('SELECT * FROM sales_orders WHERE id = ?').get(req.params.id);
      });
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to dispatch sales order' });
    }
  });

  router.put('/sales-orders/:id', requireModuleAccess('sales_orders'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const existing = db.prepare('SELECT * FROM sales_orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Sales order not found' });
      return;
    }
    const qty = Math.max(1, Number(b.qty ?? existing.qty));
    const unitPrice = Number(b.unit_price ?? existing.unit_price);
    db.prepare(
      'UPDATE sales_orders SET qty = ?, unit_price = ?, total_amount = ?, delivery_date = ?, status = ?, notes = ? WHERE id = ?'
    ).run(qty, unitPrice, qty * unitPrice, String(b.delivery_date ?? existing.delivery_date), String(b.status ?? existing.status), String(b.notes ?? existing.notes), req.params.id);
    logAudit(req, 'Sales Orders', `Updated ${String(existing.so_number)}`, `Status: ${String(b.status ?? existing.status)}`);
    res.json(db.prepare('SELECT * FROM sales_orders WHERE id = ?').get(req.params.id));
  });

  router.delete('/sales-orders/:id', requireModuleAccess('sales_orders'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM sales_orders WHERE id = ?').run(req.params.id);
    logAudit(req, 'Sales Orders', `Deleted sales order ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 17. Quick B2B Counter POS
  router.get('/pos/sales', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM pos_sales ORDER BY created_at DESC').all());
  });

  router.post('/pos/checkout', requireModuleAccess('pos'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const receipt = runTx(() => {
        const b = req.body as {
          customer_name: string;
          discount?: number;
          payment_method?: string;
          items: Array<{ product_id: string; qty: number }>;
        };
        if (!b.items || b.items.length === 0) throw new Error('Cart is empty');
        let subtotal = 0;
        const resolvedItems: Array<{ productId: string; name: string; qty: number; unitPrice: number }> = [];

        for (const item of b.items) {
          const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(item.product_id) as Record<string, unknown> | undefined;
          if (!prod) throw new Error(`Product ${item.product_id} not found`);
          const qty = Math.max(1, Number(item.qty) || 1);
          if (Number(prod.finished_stock) < qty) {
            throw new Error(`Insufficient warehouse stock for ${String(prod.name)} (Available: ${String(prod.finished_stock)})`);
          }
          const nextStock = Number(prod.finished_stock) - qty;
          const prodStatus = nextStock <= Number(prod.reorder_level) ? 'Low Stock' : 'Active';
          db.prepare('UPDATE products SET finished_stock = ?, status = ? WHERE id = ?').run(nextStock, prodStatus, String(prod.id));
          const unitPrice = Number(prod.unit_price);
          subtotal += unitPrice * qty;
          resolvedItems.push({ productId: String(prod.id), name: String(prod.name), qty, unitPrice });
        }

        const discount = Math.max(0, Number(b.discount) || 0);
        const taxable = Math.max(0, subtotal - discount);
        const tax = Math.round(taxable * 0.16);
        const total = taxable + tax;
        const id = genId('POS');
        const receiptNumber = `CNTR-${Math.floor(1050 + Math.random() * 8900)}`;

        for (const ri of resolvedItems) {
          const prodNow = db.prepare('SELECT finished_stock FROM products WHERE id = ?').get(ri.productId) as { finished_stock: number };
          db.prepare(
            'INSERT INTO stock_movements (id, movement_date, ref_code, item_type, item_id, item_name, movement_type, qty, balance_after, actor, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).run(genId('MOV'), todayIso(), receiptNumber, 'Finished Good', ri.productId, ri.name, 'POS_OUT', ri.qty, prodNow.finished_stock, req.user?.name || 'Counter POS', `Counter sale to ${b.customer_name || 'Walk-in Client'}`);
        }

        db.prepare(
          'INSERT INTO pos_sales (id, receipt_number, customer_name, items_json, subtotal, tax_amount, discount, total_amount, payment_method, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(id, receiptNumber, b.customer_name?.trim() || 'Walk-in Integrator', JSON.stringify(resolvedItems), subtotal, tax, discount, total, b.payment_method || 'Bank Transfer', nowStamp());

        logAudit(req, 'Counter POS', `Completed ${receiptNumber}`, `Total Rs ${total} (${resolvedItems.length} lines)`);
        return db.prepare('SELECT * FROM pos_sales WHERE id = ?').get(id);
      });
      res.status(201).json(receipt);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'POS checkout failed' });
    }
  });

  // 18. Invoices & Payments
  router.get('/invoices', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM invoices ORDER BY issue_date DESC, id DESC').all());
  });

  router.get('/payments', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM payments ORDER BY paid_at DESC, id DESC').all());
  });

  router.post('/invoices', requireModuleAccess('invoices'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const cust = db.prepare('SELECT id, name FROM customers WHERE id = ?').get(String(b.customer_id)) as { id: string; name: string } | undefined;
    if (!cust) {
      res.status(400).json({ error: 'Valid customer required' });
      return;
    }
    const id = genId('INV');
    const invNum = `INV-2026-${Math.floor(910 + Math.random() * 800)}`;
    const total = Math.max(1, Number(b.total_amount) || 0);
    const paid = Math.min(total, Math.max(0, Number(b.paid_amount) || 0));
    const status = paid >= total ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid';
    db.prepare(
      'INSERT INTO invoices (id, invoice_number, so_id, customer_id, customer_name, issue_date, due_date, total_amount, paid_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, invNum, String(b.so_id || 'DIRECT'), cust.id, cust.name, todayIso(), String(b.due_date || todayIso()), total, paid, status);
    db.prepare('UPDATE customers SET outstanding_balance = outstanding_balance + ? WHERE id = ?').run(total - paid, cust.id);
    logAudit(req, 'Invoices', `Issued ${invNum}`, `${cust.name} · Total ${total}`);
    res.status(201).json(db.prepare('SELECT * FROM invoices WHERE id = ?').get(id));
  });

  router.post('/invoices/:id/payments', requireModuleAccess('invoices'), (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = runTx(() => {
        const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
        if (!inv) throw new Error('Invoice not found');
        const amount = Math.max(1, Number(req.body.amount) || 0);
        const remaining = Math.max(0, Number(inv.total_amount) - Number(inv.paid_amount));
        const applied = Math.min(remaining, amount);
        if (applied <= 0) throw new Error('Invoice is already fully paid');
        const nextPaid = Number(inv.paid_amount) + applied;
        const nextStatus = nextPaid >= Number(inv.total_amount) ? 'Paid' : 'Partial';
        db.prepare('UPDATE invoices SET paid_amount = ?, status = ? WHERE id = ?').run(nextPaid, nextStatus, req.params.id);
        db.prepare('UPDATE customers SET outstanding_balance = MAX(0, outstanding_balance - ?) WHERE id = ?').run(applied, String(inv.customer_id));
        db.prepare(
          'INSERT INTO payments (id, payment_number, invoice_id, customer_name, amount, method, reference_no, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(genId('PAY'), `RCPT-${Math.floor(4500 + Math.random() * 5000)}`, String(inv.id), String(inv.customer_name), applied, String(req.body.method || 'Bank Transfer'), String(req.body.reference_no || 'TXN-REF'), todayIso());
        logAudit(req, 'Invoices', `Payment on ${String(inv.invoice_number)}`, `Recorded Rs ${applied} (${nextStatus})`);
        return db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id);
      });
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Payment recording failed' });
    }
  });

  router.delete('/invoices/:id', requireModuleAccess('invoices'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM payments WHERE invoice_id = ?').run(req.params.id);
    db.prepare('DELETE FROM invoices WHERE id = ?').run(req.params.id);
    logAudit(req, 'Invoices', `Deleted invoice ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 19. Expenses & Financials
  router.get('/expenses', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM expenses ORDER BY expense_date DESC, id DESC').all());
  });

  router.post('/expenses', requireModuleAccess('expenses'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('EXP');
    const expNum = `EXP-2026-${Math.floor(310 + Math.random() * 600)}`;
    db.prepare(
      'INSERT INTO expenses (id, expense_number, category, description, amount, expense_date, vendor_or_payee, payment_status, approved_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, expNum, String(b.category || 'Factory Utilities'), String(b.description || ''), Number(b.amount) || 0, String(b.expense_date || todayIso()), String(b.vendor_or_payee || ''), String(b.payment_status || 'Paid'), String(b.approved_by || req.user?.name || 'Admin'));
    logAudit(req, 'Expenses', `Recorded ${expNum}`, `${String(b.category)} · Rs ${Number(b.amount)}`);
    res.status(201).json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(id));
  });

  router.put('/expenses/:id', requireModuleAccess('expenses'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE expenses SET category = ?, description = ?, amount = ?, expense_date = ?, vendor_or_payee = ?, payment_status = ? WHERE id = ?'
    ).run(String(b.category), String(b.description), Number(b.amount) || 0, String(b.expense_date), String(b.vendor_or_payee), String(b.payment_status), req.params.id);
    logAudit(req, 'Expenses', `Updated expense ${req.params.id}`, String(b.payment_status));
    res.json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id));
  });

  router.delete('/expenses/:id', requireModuleAccess('expenses'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM expenses WHERE id = ?').run(req.params.id);
    logAudit(req, 'Expenses', `Deleted expense ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 20. Reports & Analytics
  router.get('/reports', (_req: Request, res: Response) => {
    const totalSales = (db.prepare('SELECT COALESCE(SUM(total_amount), 0) as t FROM invoices').get() as { t: number }).t + (db.prepare('SELECT COALESCE(SUM(total_amount), 0) as t FROM pos_sales').get() as { t: number }).t;
    const totalPurchases = (db.prepare('SELECT COALESCE(SUM(total_amount), 0) as t FROM purchase_orders').get() as { t: number }).t;
    const totalExpenses = (db.prepare('SELECT COALESCE(SUM(amount), 0) as t FROM expenses').get() as { t: number }).t;
    const totalWastageLoss = (db.prepare('SELECT COALESCE(SUM(estimated_loss), 0) as t FROM wastage_logs').get() as { t: number }).t;

    const expenseByCategory = db.prepare('SELECT category, SUM(amount) as total FROM expenses GROUP BY category ORDER BY total DESC').all();
    const productPerformance = db.prepare(`
      SELECT p.sku, p.name, p.pitch, p.finished_stock, p.unit_price, p.manufacturing_cost,
        COALESCE(SUM(so.qty), 0) as units_sold,
        COALESCE(SUM(so.total_amount), 0) as revenue
      FROM products p
      LEFT JOIN sales_orders so ON so.product_id = p.id
      GROUP BY p.id
      ORDER BY revenue DESC
    `).all();
    const productionStats = db.prepare('SELECT status, COUNT(*) as orders, COALESCE(SUM(quantity), 0) as target_units, COALESCE(SUM(completed_qty), 0) as passed_units FROM manufacturing_orders GROUP BY status').all();
    const rawConsumption = db.prepare(`
      SELECT item_name, SUM(qty) as consumed_qty
      FROM stock_movements
      WHERE movement_type = 'CONSUMPTION'
      GROUP BY item_name
      ORDER BY consumed_qty DESC
      LIMIT 8
    `).all();

    res.json({
      summary: {
        totalSales,
        totalPurchases,
        totalExpenses,
        totalWastageLoss,
        netOperatingMargin: totalSales - totalExpenses - totalWastageLoss,
      },
      expenseByCategory,
      productPerformance,
      productionStats,
      rawConsumption,
    });
  });

  // 21. Employees & Workforce
  router.get('/employees', (_req: Request, res: Response) => {
    res.json(db.prepare(`
      SELECT e.*, w.name as workstation_name
      FROM employees e
      LEFT JOIN workstations w ON w.id = e.workstation_id
      ORDER BY e.emp_code ASC
    `).all());
  });

  router.post('/employees', requireModuleAccess('employees'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const id = genId('EMP');
    const code = `LF-EMP-${Math.floor(110 + Math.random() * 880)}`;
    db.prepare(
      'INSERT INTO employees (id, emp_code, name, role_title, department, workstation_id, shift, phone, monthly_salary, overtime_allowance, attendance_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, code, String(b.name), String(b.role_title || 'SMT Operator'), String(b.department || 'SMT & Assembly'), String(b.workstation_id || ''), String(b.shift || 'Morning (08:00–16:00)'), String(b.phone || ''), Number(b.monthly_salary) || 85000, Number(b.overtime_allowance) || 0, String(b.attendance_status || 'On Duty'));
    logAudit(req, 'Employees', `Onboarded ${String(b.name)}`, `${String(b.department)} (${code})`);
    res.status(201).json(db.prepare('SELECT * FROM employees WHERE id = ?').get(id));
  });

  router.put('/employees/:id', requireModuleAccess('employees'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE employees SET name = ?, role_title = ?, department = ?, workstation_id = ?, shift = ?, phone = ?, monthly_salary = ?, overtime_allowance = ?, attendance_status = ? WHERE id = ?'
    ).run(String(b.name), String(b.role_title), String(b.department), String(b.workstation_id || ''), String(b.shift), String(b.phone), Number(b.monthly_salary) || 0, Number(b.overtime_allowance) || 0, String(b.attendance_status), req.params.id);
    logAudit(req, 'Employees', `Updated employee ${req.params.id}`, `${String(b.name)} · ${String(b.attendance_status)}`);
    res.json(db.prepare('SELECT * FROM employees WHERE id = ?').get(req.params.id));
  });

  router.delete('/employees/:id', requireModuleAccess('employees'), (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM employees WHERE id = ?').run(req.params.id);
    logAudit(req, 'Employees', `Removed employee ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  // 22. Security, Roles, Users & Audit Logs
  router.get('/users', (_req: Request, res: Response) => {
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
    ).run(id, b.name.trim(), b.email.trim().toLowerCase(), b.role || 'Production Manager', hashed, 'Active', new Date().toISOString());
    logAudit(req, 'Security', `Invited user ${b.name}`, `Role: ${b.role || 'Production Manager'}`);
    res.status(201).json(db.prepare('SELECT id, name, email, role, status, created_at FROM system_users WHERE id = ?').get(id));
  });

  router.put('/users/:id', requireModuleAccess('users'), (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as { role?: string; status?: string; name?: string };
    db.prepare('UPDATE system_users SET name = COALESCE(?, name), role = COALESCE(?, role), status = COALESCE(?, status) WHERE id = ?').run(b.name ?? null, b.role ?? null, b.status ?? null, req.params.id);
    logAudit(req, 'Security', `Updated user ${req.params.id}`, `${b.role || ''} ${b.status || ''}`.trim());
    res.json(db.prepare('SELECT id, name, email, role, status, created_at FROM system_users WHERE id = ?').get(req.params.id));
  });

  router.delete('/users/:id', requireModuleAccess('users'), (req: AuthenticatedRequest, res: Response) => {
    if (req.params.id === 'USR-001') {
      res.status(409).json({ error: 'Cannot delete primary Super Admin account.' });
      return;
    }
    db.prepare('DELETE FROM system_users WHERE id = ?').run(req.params.id);
    logAudit(req, 'Security', `Deleted user ${req.params.id}`, 'Removed');
    res.json({ deleted: req.params.id });
  });

  router.get('/roles-matrix', (_req: Request, res: Response) => {
    res.json(ROLE_PERMISSIONS);
  });

  router.get('/audit-logs', (_req: Request, res: Response) => {
    res.json(db.prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC, id DESC LIMIT 200').all());
  });

  router.post('/admin/reset-demo', requireModuleAccess('users'), (req: AuthenticatedRequest, res: Response) => {
    seedInitialData(true);
    logAudit(req, 'System', 'Reset Demo Dataset', 'Restored initial LED manufacturing ERP dataset');
    res.json({ reset: true });
  });

  return router;
}
