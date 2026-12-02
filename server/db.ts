import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'led_rental_erp.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password: string, existingSalt?: string): string {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS auth_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      admin_claimed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      company_name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      address TEXT NOT NULL,
      tax_number TEXT NOT NULL,
      tax_rate_pct REAL NOT NULL DEFAULT 16,
      currency_symbol TEXT NOT NULL DEFAULT 'PKR',
      default_print_format TEXT NOT NULL DEFAULT 'A4',
      invoice_prefix TEXT NOT NULL DEFAULT 'INV',
      quotation_prefix TEXT NOT NULL DEFAULT 'QT',
      receipt_prefix TEXT NOT NULL DEFAULT 'RCPT',
      bank_details TEXT NOT NULL DEFAULT '',
      default_terms TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      client_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      company_type TEXT NOT NULL,
      contact_person TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      credit_limit REAL NOT NULL DEFAULT 2500000,
      outstanding_balance REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      product_code TEXT NOT NULL UNIQUE,
      sku TEXT NOT NULL UNIQUE,
      barcode TEXT NOT NULL UNIQUE,
      qr_code_value TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      screen_size TEXT NOT NULL DEFAULT '500×500mm',
      pixel_pitch TEXT NOT NULL DEFAULT 'P3.9',
      panels_per_block INTEGER NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      rental_rate REAL NOT NULL DEFAULT 0,
      stock_quantity INTEGER NOT NULL DEFAULT 0,
      reserved_quantity INTEGER NOT NULL DEFAULT 0,
      available_quantity INTEGER NOT NULL DEFAULT 0,
      availability_status TEXT NOT NULL DEFAULT 'Available',
      image_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      asset_code TEXT NOT NULL UNIQUE,
      barcode TEXT NOT NULL,
      qr_code_value TEXT NOT NULL,
      product_id TEXT NOT NULL DEFAULT '',
      product_name TEXT NOT NULL,
      category TEXT NOT NULL,
      warehouse_zone TEXT NOT NULL,
      total_qty INTEGER NOT NULL DEFAULT 0,
      available_qty INTEGER NOT NULL DEFAULT 0,
      reserved_qty INTEGER NOT NULL DEFAULT 0,
      damaged_qty INTEGER NOT NULL DEFAULT 0,
      unit_cost REAL NOT NULL DEFAULT 0,
      condition_status TEXT NOT NULL DEFAULT 'Operational',
      last_checked_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      booking_number TEXT NOT NULL UNIQUE,
      event_name TEXT NOT NULL,
      client_id TEXT NOT NULL,
      client_name TEXT NOT NULL,
      venue TEXT NOT NULL,
      city TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      setup_date TEXT NOT NULL,
      dismantle_date TEXT NOT NULL,
      screen_width_ft REAL NOT NULL DEFAULT 20,
      screen_height_ft REAL NOT NULL DEFAULT 10,
      total_sqft REAL NOT NULL DEFAULT 200,
      total_panels INTEGER NOT NULL DEFAULT 80,
      vehicle_id TEXT NOT NULL DEFAULT '',
      vehicle_name TEXT NOT NULL DEFAULT '',
      lead_staff_id TEXT NOT NULL DEFAULT '',
      lead_staff_name TEXT NOT NULL DEFAULT '',
      total_amount REAL NOT NULL DEFAULT 0,
      advance_paid REAL NOT NULL DEFAULT 0,
      balance_due REAL NOT NULL DEFAULT 0,
      qr_code_value TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Confirmed',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS booking_allocations (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      qty_allocated INTEGER NOT NULL,
      rental_days INTEGER NOT NULL DEFAULT 1,
      daily_rate REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL DEFAULT 0,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      dispatch_status TEXT NOT NULL DEFAULT 'Reserved',
      damaged_qty INTEGER NOT NULL DEFAULT 0,
      missing_qty INTEGER NOT NULL DEFAULT 0,
      return_notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS quotations (
      id TEXT PRIMARY KEY,
      quote_number TEXT NOT NULL UNIQUE,
      client_id TEXT NOT NULL,
      client_name TEXT NOT NULL,
      client_phone TEXT NOT NULL DEFAULT '',
      client_email TEXT NOT NULL DEFAULT '',
      event_name TEXT NOT NULL,
      venue TEXT NOT NULL DEFAULT '',
      event_date TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      tax_rate REAL NOT NULL DEFAULT 16,
      tax_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      terms TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      qr_code_value TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Draft',
      converted_booking_id TEXT NOT NULL DEFAULT '',
      converted_invoice_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL UNIQUE,
      client_id TEXT NOT NULL,
      client_name TEXT NOT NULL,
      client_phone TEXT NOT NULL DEFAULT '',
      client_email TEXT NOT NULL DEFAULT '',
      booking_id TEXT NOT NULL DEFAULT '',
      booking_number TEXT NOT NULL DEFAULT '',
      issue_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      tax_rate REAL NOT NULL DEFAULT 16,
      tax_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      balance_due REAL NOT NULL DEFAULT 0,
      terms TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      qr_code_value TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Issued',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      receipt_number TEXT NOT NULL UNIQUE,
      client_id TEXT NOT NULL,
      client_name TEXT NOT NULL,
      invoice_id TEXT NOT NULL DEFAULT '',
      invoice_number TEXT NOT NULL DEFAULT '',
      booking_id TEXT NOT NULL DEFAULT '',
      booking_number TEXT NOT NULL DEFAULT '',
      payment_date TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      reference_no TEXT NOT NULL DEFAULT '',
      total_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      remaining_balance REAL NOT NULL DEFAULT 0,
      description TEXT NOT NULL DEFAULT '',
      qr_code_value TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Verified',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_vouchers (
      id TEXT PRIMARY KEY,
      voucher_number TEXT NOT NULL UNIQUE,
      payee_name TEXT NOT NULL,
      payee_type TEXT NOT NULL,
      category TEXT NOT NULL,
      booking_id TEXT NOT NULL DEFAULT '',
      booking_number TEXT NOT NULL DEFAULT '',
      voucher_date TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      amount REAL NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      approved_by TEXT NOT NULL DEFAULT '',
      qr_code_value TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Approved',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS event_expenses (
      id TEXT PRIMARY KEY,
      expense_code TEXT NOT NULL UNIQUE,
      booking_id TEXT NOT NULL DEFAULT '',
      booking_number TEXT NOT NULL DEFAULT '',
      event_name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      expense_date TEXT NOT NULL,
      paid_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Approved',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS monthly_expenses (
      id TEXT PRIMARY KEY,
      expense_code TEXT NOT NULL UNIQUE,
      month_label TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      vendor TEXT NOT NULL,
      amount REAL NOT NULL,
      due_date TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Paid',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trips_vehicles (
      id TEXT PRIMARY KEY,
      trip_code TEXT NOT NULL UNIQUE,
      vehicle_number TEXT NOT NULL,
      vehicle_type TEXT NOT NULL,
      driver_name TEXT NOT NULL,
      driver_phone TEXT NOT NULL,
      booking_id TEXT NOT NULL DEFAULT '',
      booking_number TEXT NOT NULL DEFAULT '',
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      departure_date TEXT NOT NULL,
      return_date TEXT NOT NULL,
      distance_km INTEGER NOT NULL DEFAULT 0,
      fuel_cost REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Scheduled',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vehicle_maintenance (
      id TEXT PRIMARY KEY,
      maint_code TEXT NOT NULL UNIQUE,
      vehicle_number TEXT NOT NULL,
      service_type TEXT NOT NULL,
      workshop TEXT NOT NULL,
      service_date TEXT NOT NULL,
      next_service_date TEXT NOT NULL,
      cost REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Completed',
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      emp_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role_title TEXT NOT NULL,
      department TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      cnic TEXT NOT NULL DEFAULT '',
      base_salary REAL NOT NULL DEFAULT 0,
      daily_allowance REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS salaries (
      id TEXT PRIMARY KEY,
      payroll_code TEXT NOT NULL UNIQUE,
      staff_id TEXT NOT NULL,
      staff_name TEXT NOT NULL,
      month_label TEXT NOT NULL,
      base_salary REAL NOT NULL,
      event_bonuses REAL NOT NULL DEFAULT 0,
      overtime_pay REAL NOT NULL DEFAULT 0,
      deductions REAL NOT NULL DEFAULT 0,
      net_salary REAL NOT NULL,
      payment_date TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'Bank Transfer',
      status TEXT NOT NULL DEFAULT 'Paid'
    );

    CREATE TABLE IF NOT EXISTS sales_leads (
      id TEXT PRIMARY KEY,
      lead_code TEXT NOT NULL UNIQUE,
      contact_name TEXT NOT NULL,
      company TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      event_type TEXT NOT NULL,
      estimated_sqft REAL NOT NULL DEFAULT 0,
      estimated_value REAL NOT NULL DEFAULT 0,
      event_date TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'Direct Inquiry',
      assigned_to TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'New',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pos_transactions (
      id TEXT PRIMARY KEY,
      receipt_number TEXT NOT NULL UNIQUE,
      transaction_type TEXT NOT NULL DEFAULT 'Rental Counter',
      client_id TEXT NOT NULL DEFAULT '',
      client_name TEXT NOT NULL,
      booking_id TEXT NOT NULL DEFAULT '',
      rental_days INTEGER NOT NULL DEFAULT 1,
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      paid_amount REAL NOT NULL,
      remaining_balance REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL,
      qr_code_value TEXT NOT NULL DEFAULT '',
      cashier_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS backup_snapshots (
      id TEXT PRIMARY KEY,
      snapshot_name TEXT NOT NULL,
      created_by TEXT NOT NULL,
      record_count INTEGER NOT NULL DEFAULT 0,
      size_kb REAL NOT NULL DEFAULT 0,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_updates (
      id TEXT PRIMARY KEY,
      version TEXT NOT NULL UNIQUE,
      release_date TEXT NOT NULL,
      channel TEXT NOT NULL,
      title TEXT NOT NULL,
      notes TEXT NOT NULL,
      applied_status TEXT NOT NULL DEFAULT 'Available',
      applied_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS cloud_sync_logs (
      id TEXT PRIMARY KEY,
      sync_target TEXT NOT NULL,
      direction TEXT NOT NULL,
      records_synced INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      details TEXT NOT NULL DEFAULT '',
      synced_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      module TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL
    );
  `);

  const authRow = db.prepare('SELECT id FROM auth_config WHERE id = 1').get();
  if (!authRow) {
    db.prepare('INSERT INTO auth_config (id, admin_claimed, updated_at) VALUES (1, 0, ?)').run(
      new Date().toISOString()
    );
  }

  seedInitialData();
}

export function seedInitialData(forceReset = false): void {
  const existingProducts = db.prepare('SELECT COUNT(*) as cnt FROM products').get() as { cnt: number };
  if (!forceReset && existingProducts.cnt > 0) {
    return;
  }

  if (forceReset) {
    const tables = [
      'audit_logs',
      'cloud_sync_logs',
      'system_updates',
      'backup_snapshots',
      'pos_transactions',
      'sales_leads',
      'salaries',
      'staff',
      'vehicle_maintenance',
      'trips_vehicles',
      'monthly_expenses',
      'event_expenses',
      'payment_vouchers',
      'payments',
      'invoices',
      'quotations',
      'booking_allocations',
      'bookings',
      'inventory_items',
      'products',
      'clients',
      'app_settings',
    ];
    for (const t of tables) {
      db.exec(`DELETE FROM ${t};`);
    }
  }

  const now = new Date().toISOString();
  const userCount = db.prepare('SELECT COUNT(*) as cnt FROM system_users').get() as { cnt: number };
  if (userCount.cnt === 0) {
    const placeholderHash = hashPassword(crypto.randomBytes(24).toString('hex'));
    const insertUser = db.prepare(
      'INSERT INTO system_users (id, name, email, role, password_hash, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    insertUser.run('USR-001', 'Danish Raza', 'danish.raza@visiontech.pk', 'Super Admin', placeholderHash, 'Active', now);
    insertUser.run('USR-002', 'Usman Tariq', 'usman.tariq@visiontech.pk', 'Operations Manager', placeholderHash, 'Active', now);
    insertUser.run('USR-003', 'Zara Qureshi', 'zara.qureshi@visiontech.pk', 'POS & Sales Officer', placeholderHash, 'Active', now);
    insertUser.run('USR-004', 'Sana Farooq', 'sana.farooq@visiontech.pk', 'Finance & Accounts', placeholderHash, 'Active', now);
    insertUser.run('USR-005', 'Kamran Malik', 'kamran.malik@visiontech.pk', 'Fleet & Logistics', placeholderHash, 'Active', now);
  }

  const settingsCount = db.prepare('SELECT COUNT(*) as cnt FROM app_settings').get() as { cnt: number };
  if (settingsCount.cnt === 0) {
    db.prepare(
      'INSERT INTO app_settings (id, company_name, tagline, phone, email, address, tax_number, tax_rate_pct, currency_symbol, default_print_format, invoice_prefix, quotation_prefix, receipt_prefix, bank_details, default_terms, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      'VisionTech LED Rentals Pvt. Ltd.',
      'Commercial LED Screen Hire, Stage Displays & AV Logistics',
      '+92-42-35781920',
      'billing@visiontech.pk',
      'Plot 18-B, Industrial AV Park, Gulberg III, Lahore',
      'NTN-4198204-7',
      16,
      'PKR',
      'A4',
      'INV',
      'QT',
      'RCPT',
      'Habib Bank Ltd · IBAN PK42HABB0019284710293847 · Title: VisionTech LED Rentals',
      '50% advance required to lock LED inventory dates. Remaining balance due prior to dismantle. Client assumes site power & security responsibility.',
      now
    );
  }

  // Clients
  const insertClient = db.prepare(
    'INSERT INTO clients (id, client_code, name, company_type, contact_person, phone, email, city, address, credit_limit, outstanding_balance, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertClient.run('CLI-01', 'CL-1001', 'Royal Palm Events & Marquees', 'Wedding & Banquets', 'Hamza Gardezi', '+92-300-8441201', 'events@royalpalm.pk', 'Lahore', 'Canal Bank Road, Lahore', 5000000, 320000, 'Active', '2026-11-10');
  insertClient.run('CLI-02', 'CL-1002', 'ExpoLive Pakistan', 'Exhibitions & Expos', 'Zainab Hayat', '+92-321-5519820', 'production@expolive.pk', 'Islamabad', 'Sector F-7 Markaz, Islamabad', 6000000, 480000, 'Active', '2026-11-12');
  insertClient.run('CLI-03', 'CL-1003', 'Crescent Corporate Summits', 'Corporate Conferences', 'Fawad Khan', '+92-333-4190221', 'av@crescentsummits.pk', 'Karachi', 'Shahrah-e-Faisal, Karachi', 4000000, 0, 'Active', '2026-11-18');
  insertClient.run('CLI-04', 'CL-1004', 'SoundWave Concert Touring', 'Live Concerts & Festivals', 'Imran Abbas', '+92-301-7728190', 'stage@soundwave.pk', 'Lahore', 'Model Town Link Road, Lahore', 4500000, 195000, 'Active', '2026-11-22');

  // Products (Connected to POS, Inventory, Bookings, Quotations, Invoices)
  const insertProd = db.prepare(
    'INSERT INTO products (id, product_code, sku, barcode, qr_code_value, name, category, description, screen_size, pixel_pitch, panels_per_block, unit_price, rental_rate, stock_quantity, reserved_quantity, available_quantity, availability_status, image_url, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertProd.run('PRD-01', 'PRD-1001', 'LED-P25-IN', '8901234500018', 'VT:PRD:PRD-1001', 'P2.5 Indoor Fine-Pitch LED Cabinet (500×500mm)', 'Indoor LED Screen', 'High-contrast 3840Hz die-cast indoor cabinet for corporate ballrooms & broadcast stages.', '500×500mm', 'P2.5', 1, 68000, 4500, 160, 48, 112, 'Partially Reserved', '/src/assets/images/led_cabinet_p25_1796220589715.jpg', 'Active', '2026-11-01');
  insertProd.run('PRD-02', 'PRD-1002', 'LED-P39-OUT', '8901234500025', 'VT:PRD:PRD-1002', 'P3.9 Outdoor IP65 Weatherproof LED Panel (500×1000mm)', 'Outdoor LED Screen', '5,500 nits daylight-visible IP65 touring cabinet for festivals & outdoor marquees.', '500×1000mm', 'P3.9', 1, 118000, 6800, 120, 40, 80, 'Partially Reserved', '/src/assets/images/led_outdoor_p39_1796220589763.jpg', 'Active', '2026-11-01');
  insertProd.run('PRD-03', 'PRD-1003', 'LED-P48-STG', '8901234500032', 'VT:PRD:PRD-1003', 'P4.8 Stage Touring Fast-Lock LED Cabinet', 'Stage & Touring', 'Lightweight touring chassis with curve-lock system for concert backdrops.', '500×1000mm', 'P4.8', 1, 94000, 5200, 96, 0, 96, 'Available', '/src/assets/images/led_outdoor_p39_1796220589763.jpg', 'Active', '2026-11-02');
  insertProd.run('PRD-04', 'PRD-1004', 'LED-P19-4K', '8901234500049', 'VT:PRD:PRD-1004', 'P1.9 Studio 4K Ultra-HD LED Cabinet', 'Indoor LED Screen', 'Broadcast-grade 7680Hz fine-pitch panel with magnetic front serviceability.', '500×500mm', 'P1.9', 1, 104000, 7500, 64, 0, 64, 'Available', '/src/assets/images/led_cabinet_p25_1796220589715.jpg', 'Active', '2026-11-03');
  insertProd.run('PRD-05', 'PRD-1005', 'PROC-VX1000', '8901234500056', 'VT:PRD:PRD-1005', 'NovaStar VX1000 4K All-in-One Video Processor', 'Video Processors', '10-port Ethernet LED video controller with Genlock & low-latency scaling.', '1U Rack', 'Controller', 1, 215000, 18000, 14, 3, 11, 'Partially Reserved', '/src/assets/images/led_smt_pcb_1796220589831.jpg', 'Active', '2026-11-04');
  insertProd.run('PRD-06', 'PRD-1006', 'RIG-TRUSS-3M', '8901234500063', 'VT:PRD:PRD-1006', 'Heavy Aluminum Box Truss Span (3m) + Chain Hoist Kit', 'Rigging & Trussing', '290×290mm spigot truss beam with hanging bar & 1-ton chain motor.', '3000mm', 'Rigging', 1, 42000, 4500, 48, 10, 38, 'Partially Reserved', '/src/assets/images/led_facility_hero_1796220589852.jpg', 'Active', '2026-11-05');
  insertProd.run('PRD-07', 'PRD-1007', 'PWR-DIST-63A', '8901234500070', 'VT:PRD:PRD-1007', '3-Phase 63A Power Distribution Rack + Socapex Loom', 'Power & Cabling', 'Industrial breaker rack with volt/amp meters and 12× PowerCON outputs.', '4U Flight Case', 'Power', 1, 88000, 7500, 18, 2, 16, 'Partially Reserved', '/src/assets/images/led_smt_pcb_1796220589831.jpg', 'Active', '2026-11-05');
  insertProd.run('PRD-08', 'PRD-1008', 'CASE-8IN1-FL', '8901234500087', 'VT:PRD:PRD-1008', '8-in-1 Heavy Duty Touring Flight Case', 'Rigging & Trussing', 'Foam-lined road case holding 8 × 500×500mm LED cabinets with locking castors.', '1050×650mm', 'Flight Case', 8, 36000, 1800, 40, 12, 28, 'Partially Reserved', '/src/assets/images/led_facility_hero_1796220589852.jpg', 'Active', '2026-11-06');

  // Inventory Items
  const insertInvItem = db.prepare(
    'INSERT INTO inventory_items (id, asset_code, barcode, qr_code_value, product_id, product_name, category, warehouse_zone, total_qty, available_qty, reserved_qty, damaged_qty, unit_cost, condition_status, last_checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertInvItem.run('INV-IT-01', 'AST-P25-A', '8901234500018', 'VT:INV:AST-P25-A', 'PRD-01', 'P2.5 Indoor Fine-Pitch LED Cabinet (500×500mm)', 'Indoor LED Screen', 'Bay A · Rack 1–4', 160, 112, 48, 2, 46500, 'Operational', '2026-12-01');
  insertInvItem.run('INV-IT-02', 'AST-P39-B', '8901234500025', 'VT:INV:AST-P39-B', 'PRD-02', 'P3.9 Outdoor IP65 Weatherproof LED Panel (500×1000mm)', 'Outdoor LED Screen', 'Bay B · Rack 1–3', 120, 80, 40, 1, 81000, 'Operational', '2026-12-01');
  insertInvItem.run('INV-IT-03', 'AST-VX1000', '8901234500056', 'VT:INV:AST-VX1000', 'PRD-05', 'NovaStar VX1000 4K All-in-One Video Processor', 'Video Processors', 'Control Room Vault', 14, 11, 3, 0, 165000, 'Operational', '2026-12-02');
  insertInvItem.run('INV-IT-04', 'AST-TRUSS-C', '8901234500063', 'VT:INV:AST-TRUSS-C', 'PRD-06', 'Heavy Aluminum Box Truss Span (3m) + Chain Hoist Kit', 'Rigging & Trussing', 'Bay C · Heavy Rigging', 48, 38, 10, 0, 29000, 'Operational', '2026-11-30');

  // Trips & Vehicles (needed before bookings FK/references)
  const insertTrip = db.prepare(
    'INSERT INTO trips_vehicles (id, trip_code, vehicle_number, vehicle_type, driver_name, driver_phone, booking_id, booking_number, origin, destination, departure_date, return_date, distance_km, fuel_cost, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertTrip.run('TRP-01', 'TRP-2026-01', 'LEA-4492', '20ft Box Truck', 'Riaz Ahmed', '+92-300-4119022', 'BK-01', 'BK-2026-301', 'Lahore Main Warehouse', 'Royal Palm Marquee, Lahore', '2026-12-01', '2026-12-05', 42, 8500, 'In Transit', '2026-12-01');
  insertTrip.run('TRP-02', 'TRP-2026-02', 'ICT-8810', '10-Wheeler Rig', 'Salman Khan', '+92-321-7782011', 'BK-02', 'BK-2026-302', 'Lahore Main Warehouse', 'Pak-China Friendship Center, Islamabad', '2026-12-06', '2026-12-10', 760, 48000, 'Scheduled', '2026-12-02');
  insertTrip.run('TRP-03', 'TRP-2026-03', 'LES-1194', 'Shehzore Pickup', 'Nadeem Tariq', '+92-333-8891200', '', '', 'Lahore Main Warehouse', 'Standby Yard', '2026-12-02', '2026-12-02', 0, 0, 'Standby', '2026-12-02');

  // Vehicle Maintenance
  const insertMaint = db.prepare(
    'INSERT INTO vehicle_maintenance (id, maint_code, vehicle_number, service_type, workshop, service_date, next_service_date, cost, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertMaint.run('MNT-01', 'VM-2026-01', 'LEA-4492', 'Hydraulic Tail-Lift Calibration', 'Hino Commercial Workshop Lahore', '2026-11-24', '2027-02-24', 28500, 'Completed', 'Replaced hydraulic seal & inspected flight case tie-down rails');
  insertMaint.run('MNT-02', 'VM-2026-02', 'ICT-8810', 'Engine Oil & Brake Overhaul', 'Isuzu Heavy Service Center', '2026-12-04', '2027-03-04', 52000, 'Scheduled', 'Pre-Islamabad highway trip safety inspection');

  // Staff
  const insertStaff = db.prepare(
    'INSERT INTO staff (id, emp_code, name, role_title, department, phone, email, cnic, base_salary, daily_allowance, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertStaff.run('STF-01', 'EMP-101', 'Usman Tariq', 'Lead LED Video Engineer', 'Technical Operations', '+92-300-4411220', 'usman.tariq@visiontech.pk', '35202-4419022-1', 145000, 3500, 'On Event');
  insertStaff.run('STF-02', 'EMP-102', 'Hassan Raza', 'Chief Rigging & Truss Supervisor', 'Stage & Rigging', '+92-333-8811902', 'hassan.raza@visiontech.pk', '35201-8891022-3', 118000, 3000, 'Active');
  insertStaff.run('STF-03', 'EMP-103', 'Riaz Ahmed', 'Heavy Fleet Driver', 'Fleet & Logistics', '+92-300-4119022', 'riaz.driver@visiontech.pk', '35202-1190233-5', 72000, 2200, 'On Event');
  insertStaff.run('STF-04', 'EMP-104', 'Zara Qureshi', 'Senior Rental Sales Executive', 'Sales & CRM', '+92-321-5522331', 'zara.qureshi@visiontech.pk', '35202-9910293-2', 110000, 1500, 'Active');

  // Salaries
  const insertSalary = db.prepare(
    'INSERT INTO salaries (id, payroll_code, staff_id, staff_name, month_label, base_salary, event_bonuses, overtime_pay, deductions, net_salary, payment_date, payment_method, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertSalary.run('SAL-01', 'PAY-NOV-101', 'STF-01', 'Usman Tariq', 'November 2026', 145000, 24000, 12000, 0, 181000, '2026-11-30', 'Bank Transfer', 'Paid');
  insertSalary.run('SAL-02', 'PAY-NOV-102', 'STF-02', 'Hassan Raza', 'November 2026', 118000, 18000, 9000, 2500, 142500, '2026-11-30', 'Bank Transfer', 'Paid');
  insertSalary.run('SAL-03', 'PAY-DEC-103', 'STF-03', 'Riaz Ahmed', 'December 2026', 72000, 14000, 6500, 0, 92500, '2026-12-05', 'Bank Transfer', 'Pending');

  // Bookings (Events) + Allocations
  const insertBooking = db.prepare(
    'INSERT INTO bookings (id, booking_number, event_name, client_id, client_name, venue, city, start_date, end_date, setup_date, dismantle_date, screen_width_ft, screen_height_ft, total_sqft, total_panels, vehicle_id, vehicle_name, lead_staff_id, lead_staff_name, total_amount, advance_paid, balance_due, qr_code_value, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertBooking.run('BK-01', 'BK-2026-301', 'Gardezi Corporate Gala & Stage Wall', 'CLI-01', 'Royal Palm Events & Marquees', 'Royal Palm Grand Ballroom', 'Lahore', '2026-12-02', '2026-12-04', '2026-12-01', '2026-12-05', 24, 12, 288, 48, 'TRP-01', 'LEA-4492 · 20ft Box Truck', 'STF-01', 'Usman Tariq', 840000, 520000, 320000, 'VT:BK:BK-2026-301', 'Live Event', '24×12 ft P2.5 seamless backdrop + dual NovaStar VX1000 redundancy', '2026-11-26');
  insertBooking.run('BK-02', 'BK-2026-302', 'TechExpo Pakistan 2026 Main Stage', 'CLI-02', 'ExpoLive Pakistan', 'Pak-China Friendship Center', 'Islamabad', '2026-12-07', '2026-12-09', '2026-12-06', '2026-12-10', 30, 15, 450, 40, 'TRP-02', 'ICT-8810 · 10-Wheeler Rig', 'STF-02', 'Hassan Raza', 1120000, 640000, 480000, 'VT:BK:BK-2026-302', 'Confirmed', 'High-brightness P3.9 outdoor stage main wall + trussing', '2026-11-28');
  insertBooking.run('BK-03', 'BK-2026-303', 'Crescent Annual Leadership Summit', 'CLI-03', 'Crescent Corporate Summits', 'Pearl Continental Ballroom', 'Karachi', '2026-11-22', '2026-11-24', '2026-11-21', '2026-11-25', 20, 10, 200, 32, 'TRP-01', 'LEA-4492 · 20ft Box Truck', 'STF-01', 'Usman Tariq', 580000, 580000, 0, 'VT:BK:BK-2026-303', 'Completed', 'All panels returned clean & tested post-event', '2026-11-18');

  const insertAlloc = db.prepare(
    'INSERT INTO booking_allocations (id, booking_id, product_id, product_name, qty_allocated, rental_days, daily_rate, line_total, start_date, end_date, dispatch_status, damaged_qty, missing_qty, return_notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertAlloc.run('BAL-01', 'BK-01', 'PRD-01', 'P2.5 Indoor Fine-Pitch LED Cabinet (500×500mm)', 48, 3, 4500, 648000, '2026-12-01', '2026-12-05', 'Dispatched', 0, 0, '');
  insertAlloc.run('BAL-02', 'BK-01', 'PRD-05', 'NovaStar VX1000 4K All-in-One Video Processor', 2, 3, 18000, 108000, '2026-12-01', '2026-12-05', 'Dispatched', 0, 0, '');
  insertAlloc.run('BAL-03', 'BK-02', 'PRD-02', 'P3.9 Outdoor IP65 Weatherproof LED Panel (500×1000mm)', 40, 3, 6800, 816000, '2026-12-06', '2026-12-10', 'Reserved', 0, 0, '');
  insertAlloc.run('BAL-04', 'BK-02', 'PRD-06', 'Heavy Aluminum Box Truss Span (3m) + Chain Hoist Kit', 10, 3, 4500, 135000, '2026-12-06', '2026-12-10', 'Reserved', 0, 0, '');

  // Quotations (Multi-line items for Live Split Preview)
  const insertQT = db.prepare(
    'INSERT INTO quotations (id, quote_number, client_id, client_name, client_phone, client_email, event_name, venue, event_date, valid_until, items_json, subtotal, discount, tax_rate, tax_amount, total_amount, terms, notes, qr_code_value, status, converted_booking_id, converted_invoice_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertQT.run(
    'QT-01',
    'QT-2026-501',
    'CLI-04',
    'SoundWave Concert Touring',
    '+92-301-7728190',
    'stage@soundwave.pk',
    'Winter Music & Arts Festival',
    'Alhamra Open Air Amphitheater, Lahore',
    '2026-12-18',
    '2026-12-12',
    JSON.stringify([
      { product_id: 'PRD-02', product_code: 'PRD-1002', name: 'P3.9 Outdoor IP65 Weatherproof LED Panel', description: 'Main stage 30×15 ft wall (45 panels)', qty: 45, days: 2, unit_price: 6800, line_total: 612000 },
      { product_id: 'PRD-05', product_code: 'PRD-1005', name: 'NovaStar VX1000 4K Video Processor', description: 'Primary + backup hot-swap controller', qty: 2, days: 2, unit_price: 18000, line_total: 72000 },
      { product_id: 'PRD-06', product_code: 'PRD-1006', name: 'Heavy Aluminum Box Truss Span (3m)', description: 'Ground support rigging & hoist kit', qty: 8, days: 2, unit_price: 4500, line_total: 72000 },
    ]),
    756000,
    26000,
    16,
    116800,
    846800,
    '50% booking advance upon confirmation; balance prior to load-out. 24-hour site technician support included.',
    'Includes redundant fiber link & waterproof power distro rack.',
    'VT:QT:QT-2026-501',
    'Sent',
    '',
    '',
    '2026-12-01'
  );

  // Invoices
  const insertInv = db.prepare(
    'INSERT INTO invoices (id, invoice_number, client_id, client_name, client_phone, client_email, booking_id, booking_number, issue_date, due_date, items_json, subtotal, discount, tax_rate, tax_amount, total_amount, paid_amount, balance_due, terms, notes, qr_code_value, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertInv.run(
    'INV-01',
    'INV-2026-901',
    'CLI-01',
    'Royal Palm Events & Marquees',
    '+92-300-8441201',
    'events@royalpalm.pk',
    'BK-01',
    'BK-2026-301',
    '2026-11-28',
    '2026-12-10',
    JSON.stringify([
      { product_id: 'PRD-01', product_code: 'PRD-1001', name: 'P2.5 Indoor Fine-Pitch LED Cabinet', description: '48 cabinets × 3 event days', qty: 48, days: 3, unit_price: 4500, line_total: 648000 },
      { product_id: 'PRD-05', product_code: 'PRD-1005', name: 'NovaStar VX1000 4K Video Processor', description: 'Dual redundant processors × 3 days', qty: 2, days: 3, unit_price: 18000, line_total: 108000 },
    ]),
    756000,
    31862,
    16,
    115862,
    840000,
    520000,
    320000,
    'Payable via HBL IBFT or crossed corporate cheque in favor of VisionTech LED Rentals Pvt. Ltd.',
    'Event booking BK-2026-301 · Royal Palm Grand Ballroom.',
    'VT:INV:INV-2026-901',
    'Partial',
    '2026-11-28'
  );
  insertInv.run(
    'INV-02',
    'INV-2026-902',
    'CLI-02',
    'ExpoLive Pakistan',
    '+92-321-5519820',
    'production@expolive.pk',
    'BK-02',
    'BK-2026-302',
    '2026-11-30',
    '2026-12-12',
    JSON.stringify([
      { product_id: 'PRD-02', product_code: 'PRD-1002', name: 'P3.9 Outdoor IP65 LED Panel', description: '40 cabinets × 3 event days', qty: 40, days: 3, unit_price: 6800, line_total: 816000 },
      { product_id: 'PRD-06', product_code: 'PRD-1006', name: 'Heavy Aluminum Box Truss Span (3m)', description: '10 spans × 3 days', qty: 10, days: 3, unit_price: 4500, line_total: 135000 },
    ]),
    951000,
    0,
    17.77,
    169000,
    1120000,
    640000,
    480000,
    '50% advance settled; balance payable prior to Islamabad dispatch.',
    'TechExpo Pakistan 2026 Main Stage.',
    'VT:INV:INV-2026-902',
    'Partial',
    '2026-11-30'
  );

  // Payments (Printable Receipts)
  const insertPayment = db.prepare(
    'INSERT INTO payments (id, receipt_number, client_id, client_name, invoice_id, invoice_number, booking_id, booking_number, payment_date, payment_method, reference_no, total_amount, paid_amount, remaining_balance, description, qr_code_value, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertPayment.run('PAY-01', 'RCPT-2026-401', 'CLI-01', 'Royal Palm Events & Marquees', 'INV-01', 'INV-2026-901', 'BK-01', 'BK-2026-301', '2026-11-29 14:30', 'Bank Transfer', 'HBL-IBFT-88412', 840000, 520000, 320000, 'Advance rental settlement for Gardezi Corporate Gala', 'VT:RCPT:RCPT-2026-401', 'Verified', '2026-11-29');
  insertPayment.run('PAY-02', 'RCPT-2026-402', 'CLI-02', 'ExpoLive Pakistan', 'INV-02', 'INV-2026-902', 'BK-02', 'BK-2026-302', '2026-12-01 11:15', 'Cheque', 'MCB-CHQ-99201', 1120000, 640000, 480000, 'Booking advance for TechExpo Pakistan 2026', 'VT:RCPT:RCPT-2026-402', 'Verified', '2026-12-01');

  // Payment Vouchers
  const insertVoucher = db.prepare(
    'INSERT INTO payment_vouchers (id, voucher_number, payee_name, payee_type, category, booking_id, booking_number, voucher_date, payment_method, amount, description, approved_by, qr_code_value, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertVoucher.run('VCH-01', 'VCH-2026-101', 'Riaz Ahmed (Fleet Driver)', 'Staff', 'Diesel & Highway Toll', 'BK-02', 'BK-2026-302', '2026-12-02', 'Cash', 48000, 'M-2 Motorway fuel & toll advance for ICT-8810 rig', 'Danish Raza', 'VT:VCH:VCH-2026-101', 'Paid', '2026-12-02');
  insertVoucher.run('VCH-02', 'VCH-2026-102', 'PowerGen Rentals Lahore', 'Vendor', 'Silent Generator Hire', 'BK-01', 'BK-2026-301', '2026-12-01', 'Bank Transfer', 65000, '60 kVA soundproof generator backup for Royal Palm event', 'Sana Farooq', 'VT:VCH:VCH-2026-102', 'Approved', '2026-12-01');

  // Event Expenses
  const insertEventExp = db.prepare(
    'INSERT INTO event_expenses (id, expense_code, booking_id, booking_number, event_name, category, description, amount, expense_date, paid_by, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertEventExp.run('EEX-01', 'EEX-2026-01', 'BK-01', 'BK-2026-301', 'Gardezi Corporate Gala & Stage Wall', 'Rigging Labor', '6 stage crew members setup & dismantle allowance', 36000, '2026-12-01', 'Usman Tariq', 'Approved', '2026-12-01');
  insertEventExp.run('EEX-02', 'EEX-2026-02', 'BK-01', 'BK-2026-301', 'Gardezi Corporate Gala & Stage Wall', 'Transport', 'Local 20ft truck round-trip & loading crew', 18500, '2026-12-01', 'Kamran Malik', 'Approved', '2026-12-01');

  // Monthly Expenses
  const insertMonthExp = db.prepare(
    'INSERT INTO monthly_expenses (id, expense_code, month_label, category, description, vendor, amount, due_date, payment_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertMonthExp.run('MEX-01', 'MEX-DEC-01', 'December 2026', 'Warehouse Rent', 'Gulberg III 12,000 sq.ft LED equipment bay lease', 'Al-Fatah Industrial Estates', 320000, '2026-12-05', 'Paid', '2026-12-01');
  insertMonthExp.run('MEX-02', 'MEX-DEC-02', 'December 2026', 'Electricity & Cooling', 'LESCO 3-phase testing bay & humidity control', 'LESCO Commercial', 142000, '2026-12-10', 'Paid', '2026-12-01');

  // Sales Leads
  const insertLead = db.prepare(
    'INSERT INTO sales_leads (id, lead_code, contact_name, company, phone, email, event_type, estimated_sqft, estimated_value, event_date, source, assigned_to, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertLead.run('LED-01', 'LD-2026-01', 'Tariq Jamil', 'Lahore Fashion Council', '+92-300-9128371', 'ops@lfc.pk', 'Runway 360 LED Stage', 400, 950000, '2026-12-22', 'Referral', 'Zara Qureshi', 'Site Survey', 'Needs curved P2.6 screen + 2 processors', '2026-11-30');
  insertLead.run('LED-02', 'LD-2026-02', 'Sadia Mansoor', 'National Bank Summit', '+92-321-8841290', 'events@nbp-summit.pk', 'Corporate AGM Wall', 320, 720000, '2026-12-28', 'Inbound Web', 'Zara Qureshi', 'Quoted', 'Sent preliminary layout options', '2026-12-01');

  // POS Transactions
  const insertPos = db.prepare(
    'INSERT INTO pos_transactions (id, receipt_number, transaction_type, client_id, client_name, booking_id, rental_days, items_json, subtotal, discount, tax_amount, total_amount, paid_amount, remaining_balance, payment_method, qr_code_value, cashier_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertPos.run(
    'POS-01',
    'POS-2026-1001',
    'Rental Counter',
    'CLI-04',
    'SoundWave Concert Touring',
    '',
    1,
    JSON.stringify([
      { product_id: 'PRD-05', product_code: 'PRD-1005', barcode: '8901234500056', name: 'NovaStar VX1000 4K All-in-One Video Processor', qty: 1, days: 1, unit_price: 18000, line_total: 18000 },
    ]),
    18000,
    0,
    2880,
    20880,
    20880,
    0,
    'Cash',
    'VT:POS:POS-2026-1001',
    'Zara Qureshi',
    '2026-12-01 17:15'
  );

  // Updates System
  const insertUpd = db.prepare(
    'INSERT INTO system_updates (id, version, release_date, channel, title, notes, applied_status, applied_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertUpd.run('UPD-01', 'v4.2.0', '2026-11-20', 'Stable', 'Camera QR & Barcode Scanner Engine', 'Added cross-browser webcam & rear-camera EAN-13/Code-128/QR decoding with direct POS lookup.', 'Applied', '2026-11-21');
  insertUpd.run('UPD-02', 'v4.3.0', '2026-12-01', 'Stable', 'iOS-27 Frosted Glass UI & Split Live Document Preview', 'Upgraded invoices & quotations to live split-screen preview with instant A4 & 80mm/58mm PDF export.', 'Applied', '2026-12-02');
  insertUpd.run('UPD-03', 'v4.3.5', '2026-12-02', 'Release Candidate', 'Automated Booking Conflict & Maintenance Lock', 'Enhances equipment reservation validation during overlapping fleet maintenance windows.', 'Available', '');

  // Cloud Sync Logs
  const insertCloud = db.prepare(
    'INSERT INTO cloud_sync_logs (id, sync_target, direction, records_synced, status, latency_ms, details, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertCloud.run('CLD-01', 'Supabase PostgreSQL Primary', 'Bidirectional', 148, 'Healthy', 42, 'Synced bookings, products, invoices, payments & audit trail', '2026-12-02 09:00');
  insertCloud.run('CLD-02', 'FastAPI Cloud Worker', 'Health Probe', 0, 'Standby', 18, 'Local SQLite active; FastAPI proxy ready when FASTAPI_BACKEND_URL is configured', '2026-12-02 09:05');

  // Audit Logs
  const insertAudit = db.prepare(
    'INSERT INTO audit_logs (id, timestamp, actor_name, actor_role, module, action, details) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  insertAudit.run('AUD-01', '2026-12-02 09:15', 'Danish Raza', 'Super Admin', 'Bookings', 'Dispatched BK-2026-301', 'Allocated 48 × P2.5 cabinets & 2 × VX1000 processors to Royal Palm');
  insertAudit.run('AUD-02', '2026-12-01 17:15', 'Zara Qureshi', 'POS & Sales Officer', 'POS', 'Completed POS-2026-1001', 'Counter rental checkout for SoundWave Concert Touring (PKR 20,880)');
  insertAudit.run('AUD-03', '2026-11-29 14:30', 'Sana Farooq', 'Finance & Accounts', 'Payments', 'Verified RCPT-2026-401', 'Received PKR 520,000 advance on INV-2026-901');
}
