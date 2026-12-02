import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'led_erp.db');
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

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      pitch_range TEXT NOT NULL,
      ip_rating TEXT NOT NULL,
      driver_ic TEXT NOT NULL,
      cabinet_standard TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category_id TEXT NOT NULL,
      category_name TEXT NOT NULL,
      pitch TEXT NOT NULL,
      brightness_nits INTEGER NOT NULL,
      refresh_rate_hz INTEGER NOT NULL,
      resolution TEXT NOT NULL,
      cabinet_size TEXT NOT NULL,
      unit_price REAL NOT NULL,
      manufacturing_cost REAL NOT NULL,
      finished_stock INTEGER NOT NULL DEFAULT 0,
      reorder_level INTEGER NOT NULL DEFAULT 20,
      status TEXT NOT NULL DEFAULT 'Active',
      image_url TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      contact_person TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      category TEXT NOT NULL,
      rating REAL NOT NULL DEFAULT 4.5,
      payable_balance REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS raw_materials (
      id TEXT PRIMARY KEY,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit TEXT NOT NULL,
      qty_on_hand REAL NOT NULL DEFAULT 0,
      reorder_level REAL NOT NULL DEFAULT 50,
      unit_cost REAL NOT NULL,
      warehouse_bin TEXT NOT NULL,
      supplier_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'In Stock'
    );

    CREATE TABLE IF NOT EXISTS bom_items (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      raw_material_id TEXT NOT NULL,
      qty_per_unit REAL NOT NULL,
      scrap_factor_pct REAL NOT NULL DEFAULT 2,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS workstations (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      stage_type TEXT NOT NULL,
      capacity_per_day INTEGER NOT NULL,
      supervisor TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Operational'
    );

    CREATE TABLE IF NOT EXISTS manufacturing_orders (
      id TEXT PRIMARY KEY,
      mo_number TEXT NOT NULL UNIQUE,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      completed_qty INTEGER NOT NULL DEFAULT 0,
      rejected_qty INTEGER NOT NULL DEFAULT 0,
      workstation_id TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'Normal',
      start_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Planned',
      materials_consumed INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS work_orders (
      id TEXT PRIMARY KEY,
      wo_number TEXT NOT NULL UNIQUE,
      mo_id TEXT NOT NULL,
      mo_number TEXT NOT NULL,
      stage_name TEXT NOT NULL,
      workstation_id TEXT NOT NULL,
      workstation_name TEXT NOT NULL,
      assigned_operator TEXT NOT NULL,
      target_qty INTEGER NOT NULL,
      completed_qty INTEGER NOT NULL DEFAULT 0,
      progress_pct INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Queued',
      started_at TEXT NOT NULL DEFAULT '',
      completed_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS qc_inspections (
      id TEXT PRIMARY KEY,
      qc_number TEXT NOT NULL UNIQUE,
      mo_id TEXT NOT NULL,
      mo_number TEXT NOT NULL,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      inspector TEXT NOT NULL,
      inspected_qty INTEGER NOT NULL,
      passed_qty INTEGER NOT NULL,
      rejected_qty INTEGER NOT NULL,
      dead_pixel_pass INTEGER NOT NULL DEFAULT 1,
      color_uniformity_pass INTEGER NOT NULL DEFAULT 1,
      burn_in_72h_pass INTEGER NOT NULL DEFAULT 1,
      ip_seal_pass INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      inspected_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wastage_logs (
      id TEXT PRIMARY KEY,
      ticket_number TEXT NOT NULL UNIQUE,
      item_name TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_ref TEXT NOT NULL,
      qty INTEGER NOT NULL,
      defect_type TEXT NOT NULL,
      disposition TEXT NOT NULL,
      estimated_loss REAL NOT NULL,
      reported_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      movement_date TEXT NOT NULL,
      ref_code TEXT NOT NULL,
      item_type TEXT NOT NULL,
      item_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      movement_type TEXT NOT NULL,
      qty REAL NOT NULL,
      balance_after REAL NOT NULL,
      actor TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id TEXT PRIMARY KEY,
      po_number TEXT NOT NULL UNIQUE,
      supplier_id TEXT NOT NULL,
      supplier_name TEXT NOT NULL,
      raw_material_id TEXT NOT NULL,
      raw_material_name TEXT NOT NULL,
      qty REAL NOT NULL,
      unit_cost REAL NOT NULL,
      total_amount REAL NOT NULL,
      expected_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Ordered',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      company_type TEXT NOT NULL,
      contact_person TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      city TEXT NOT NULL,
      credit_limit REAL NOT NULL DEFAULT 1000000,
      outstanding_balance REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active'
    );

    CREATE TABLE IF NOT EXISTS quotations (
      id TEXT PRIMARY KEY,
      quote_number TEXT NOT NULL UNIQUE,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      qty INTEGER NOT NULL,
      sq_ft REAL NOT NULL,
      unit_price REAL NOT NULL,
      controller_fee REAL NOT NULL DEFAULT 0,
      installation_fee REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      valid_until TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Sent',
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS sales_orders (
      id TEXT PRIMARY KEY,
      so_number TEXT NOT NULL UNIQUE,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      qty INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      total_amount REAL NOT NULL,
      delivery_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Confirmed',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL UNIQUE,
      so_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      total_amount REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Unpaid'
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      payment_number TEXT NOT NULL UNIQUE,
      invoice_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      amount REAL NOT NULL,
      method TEXT NOT NULL,
      reference_no TEXT NOT NULL,
      paid_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pos_sales (
      id TEXT PRIMARY KEY,
      receipt_number TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL,
      tax_amount REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      expense_number TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      expense_date TEXT NOT NULL,
      vendor_or_payee TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Paid',
      approved_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      emp_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role_title TEXT NOT NULL,
      department TEXT NOT NULL,
      workstation_id TEXT NOT NULL DEFAULT '',
      shift TEXT NOT NULL,
      phone TEXT NOT NULL,
      monthly_salary REAL NOT NULL,
      overtime_allowance REAL NOT NULL DEFAULT 0,
      attendance_status TEXT NOT NULL DEFAULT 'On Duty'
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
      'employees',
      'expenses',
      'pos_sales',
      'payments',
      'invoices',
      'sales_orders',
      'quotations',
      'customers',
      'purchase_orders',
      'stock_movements',
      'wastage_logs',
      'qc_inspections',
      'work_orders',
      'manufacturing_orders',
      'workstations',
      'bom_items',
      'raw_materials',
      'suppliers',
      'products',
      'categories',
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
    insertUser.run('USR-001', 'Danish Raza', 'danish.raza@lumenforge.io', 'Super Admin', placeholderHash, 'Active', now);
    insertUser.run('USR-002', 'Usman Tariq', 'usman.tariq@lumenforge.io', 'Production Manager', placeholderHash, 'Active', now);
    insertUser.run('USR-003', 'Ayesha Siddiqui', 'ayesha.siddiqui@lumenforge.io', 'QC Inspector', placeholderHash, 'Active', now);
    insertUser.run('USR-004', 'Kamran Malik', 'kamran.malik@lumenforge.io', 'Inventory Manager', placeholderHash, 'Active', now);
    insertUser.run('USR-005', 'Sana Farooq', 'sana.farooq@lumenforge.io', 'Accountant', placeholderHash, 'Active', now);
  }

  // Categories
  const insertCat = db.prepare(
    'INSERT INTO categories (id, name, pitch_range, ip_rating, driver_ic, cabinet_standard, description, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertCat.run('CAT-01', 'Indoor Fine-Pitch Series', 'P1.2 – P2.5', 'IP30', 'MBI5252 16-bit', '600×337.5mm / 500×500mm', 'Control rooms, broadcast studios & boardrooms', 'Active');
  insertCat.run('CAT-02', 'Outdoor IP65 Commercial', 'P3.9 – P6.6', 'IP65 / IP54', 'ICND2153 High-Refresh', '500×1000mm / 960×960mm', 'DOOH billboards, architectural facades & stadium walls', 'Active');
  insertCat.run('CAT-03', 'Rental Touring Cabinets', 'P2.6 – P4.8', 'IP65', 'MBI5153 PWM', '500×500mm Die-Cast', 'Fast-lock touring cabinets with curved corner locks', 'Active');
  insertCat.run('CAT-04', 'Transparent Mesh Glass', 'P3.9-7.8', 'IP43', 'SM16207S', '1000×500mm Frame', 'High-transparency retail storefront glass displays', 'Active');

  // LED Products
  const insertProd = db.prepare(
    'INSERT INTO products (id, sku, name, category_id, category_name, pitch, brightness_nits, refresh_rate_hz, resolution, cabinet_size, unit_price, manufacturing_cost, finished_stock, reorder_level, status, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertProd.run('PRD-01', 'LF-P25-IN', 'LumenPro P2.5 Die-Cast Indoor Cabinet', 'CAT-01', 'Indoor Fine-Pitch Series', 'P2.5', 1100, 3840, '200×200 px', '500×500mm', 68000, 46500, 145, 40, 'Active', '/src/assets/images/led_cabinet_p25_1796220589715.jpg');
  insertProd.run('PRD-02', 'LF-P19-4K', 'LumenFine P1.9 Studio 4K Cabinet', 'CAT-01', 'Indoor Fine-Pitch Series', 'P1.9', 950, 7680, '256×256 px', '500×500mm', 104000, 72000, 58, 30, 'Active', '/src/assets/images/led_cabinet_p25_1796220589715.jpg');
  insertProd.run('PRD-03', 'LF-P39-OUT', 'TitanWall P3.9 IP65 Outdoor Cabinet', 'CAT-02', 'Outdoor IP65 Commercial', 'P3.9', 5200, 3840, '128×256 px', '500×1000mm', 118000, 81000, 92, 35, 'Active', '/src/assets/images/led_outdoor_p39_1796220589763.jpg');
  insertProd.run('PRD-04', 'LF-P48-STG', 'TourStage P4.8 Fast-Lock Rental Panel', 'CAT-03', 'Rental Touring Cabinets', 'P4.8', 4800, 3840, '104×208 px', '500×1000mm', 94000, 63500, 28, 30, 'Low Stock', '/src/assets/images/led_outdoor_p39_1796220589763.jpg');
  insertProd.run('PRD-05', 'LF-P66-BB', 'HighwayMax P6.6 High-Brightness Billboard', 'CAT-02', 'Outdoor IP65 Commercial', 'P6.6', 7000, 3840, '144×144 px', '960×960mm', 142000, 98000, 44, 20, 'Active', '/src/assets/images/led_outdoor_p39_1796220589763.jpg');
  insertProd.run('PRD-06', 'LF-TR39-GL', 'AeroMesh P3.9-7.8 Transparent Glass Panel', 'CAT-04', 'Transparent Mesh Glass', 'P3.9-7.8', 4200, 3840, '256×64 px', '1000×500mm', 129000, 87500, 18, 25, 'Low Stock', '/src/assets/images/led_smt_pcb_1796220589831.jpg');

  // Suppliers
  const insertSup = db.prepare(
    'INSERT INTO suppliers (id, name, contact_person, phone, email, category, rating, payable_balance, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertSup.run('SUP-01', 'NationStar Optoelectronics Ltd', 'Li Wei', '+86-757-8210-3341', 'sales@nationstar-led.cn', 'SMD LED Chips & Diodes', 4.9, 420000, 'Active');
  insertSup.run('SUP-02', 'NovaStar Tech Co.', 'Zhang Min', '+86-29-8450-7000', 'oem@novastar.tech', 'Receiving Cards & Controllers', 4.8, 185000, 'Active');
  insertSup.run('SUP-03', 'MeanWell Industrial Power', 'Tariq Mehmood', '+92-300-5198221', 'industrial@meanwell-pk.com', '5V SMPS Power Supplies', 4.7, 92000, 'Active');
  insertSup.run('SUP-04', 'AluCast Precision Foundry', 'Bilal Qureshi', '+92-321-8441902', 'cnc@alucast-pk.com', 'Die-Cast Aluminum Chassis', 4.6, 0, 'Active');
  insertSup.run('SUP-05', 'Shenzhen PCB MicroFab', 'Chen Hao', '+86-755-2984-1120', 'fab@szmicropcb.com', '4-Layer Black ENIG PCBs', 4.8, 145000, 'Active');

  // Raw Materials
  const insertRM = db.prepare(
    'INSERT INTO raw_materials (id, sku, name, category, unit, qty_on_hand, reorder_level, unit_cost, warehouse_bin, supplier_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertRM.run('RM-01', 'RM-SMD2121', 'NationStar SMD2121 RGB LED Reel (10k pcs)', 'LED Diodes', 'reel', 180, 50, 8200, 'BIN-A01', 'SUP-01', 'In Stock');
  insertRM.run('RM-02', 'RM-PCB-P25', 'P2.5 4-Layer ENIG Module PCB (320×160mm)', 'PCBs', 'pcs', 940, 300, 1450, 'BIN-A04', 'SUP-05', 'In Stock');
  insertRM.run('RM-03', 'RM-IC-MBI', 'Macroblock MBI5252 16-bit Driver IC', 'Driver ICs', 'pcs', 2400, 800, 185, 'BIN-B02', 'SUP-01', 'In Stock');
  insertRM.run('RM-04', 'RM-RCV-A8S', 'NovaStar A8s Receiving Card', 'Control Electronics', 'pcs', 110, 120, 9200, 'BIN-C01', 'SUP-02', 'Low Stock');
  insertRM.run('RM-05', 'RM-PSU-5V60', 'MeanWell UHP-300-5 (5V 60A Fanless SMPS)', 'Power Supplies', 'pcs', 340, 100, 4800, 'BIN-D02', 'SUP-03', 'In Stock');
  insertRM.run('RM-06', 'RM-CAB-500', 'CNC Die-Cast Aluminum Frame 500×500mm', 'Mechanical Chassis', 'pcs', 210, 80, 6400, 'BIN-E01', 'SUP-04', 'In Stock');
  insertRM.run('RM-07', 'RM-MSK-SIL', 'Anti-Glare Matte Silicone Mask & Louvers', 'Optics & Masks', 'pcs', 62, 150, 650, 'BIN-A07', 'SUP-04', 'Low Stock');
  insertRM.run('RM-08', 'RM-PWRCON', 'IP65 PowerCON + EtherCON Connector Harness', 'Cabling & Locks', 'set', 410, 120, 1150, 'BIN-F03', 'SUP-02', 'In Stock');

  // BOM Items
  const insertBom = db.prepare(
    'INSERT INTO bom_items (id, product_id, raw_material_id, qty_per_unit, scrap_factor_pct, notes) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertBom.run('BOM-01', 'PRD-01', 'RM-02', 4, 2, '4 × 250×250mm PCBs per 500×500 cabinet');
  insertBom.run('BOM-02', 'PRD-01', 'RM-01', 1, 1.5, 'SMD2121 diode reel allocation');
  insertBom.run('BOM-03', 'PRD-01', 'RM-03', 24, 1, 'Constant-current PWM driver ICs');
  insertBom.run('BOM-04', 'PRD-01', 'RM-04', 1, 0, 'Primary NovaStar receiving card');
  insertBom.run('BOM-05', 'PRD-01', 'RM-05', 2, 0, 'Dual redundant 5V 60A SMPS');
  insertBom.run('BOM-06', 'PRD-01', 'RM-06', 1, 0, 'Die-cast aluminum cabinet enclosure');
  insertBom.run('BOM-07', 'PRD-01', 'RM-08', 1, 1, 'Power & signal harness');
  insertBom.run('BOM-08', 'PRD-03', 'RM-02', 8, 2, '8 outdoor potted PCBs per 500×1000mm cabinet');
  insertBom.run('BOM-09', 'PRD-03', 'RM-04', 1, 0, 'NovaStar A8s receiving card');
  insertBom.run('BOM-10', 'PRD-03', 'RM-05', 3, 0, 'Triple 5V 60A SMPS for 5200 nits');
  insertBom.run('BOM-11', 'PRD-03', 'RM-07', 8, 2, 'UV-resistant outdoor louvers');
  insertBom.run('BOM-12', 'PRD-03', 'RM-08', 1, 1, 'IP65 waterproof PowerCON harness');

  // Workstations
  const insertWS = db.prepare(
    'INSERT INTO workstations (id, code, name, stage_type, capacity_per_day, supervisor, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  insertWS.run('WS-01', 'LINE-SMT-A', 'High-Speed SMT Pick & Place Line A', 'SMT Assembly', 120, 'Usman Tariq', 'Operational');
  insertWS.run('WS-02', 'LINE-POT-B', 'Automated Glue Potting & Silicone Masking', 'Encapsulation', 95, 'Hassan Raza', 'Operational');
  insertWS.run('WS-03', 'LINE-CAB-C', 'Die-Cast Chassis & Power Assembly Bay', 'Cabinet Integration', 80, 'Adeel Shah', 'Operational');
  insertWS.run('WS-04', 'BAY-AGE-72', '72-Hour Thermal Aging & Burn-In Rack', 'Aging & Burn-In', 140, 'Faisal Mehmood', 'Operational');
  insertWS.run('WS-05', 'LAB-CAL-01', 'Chroma Optical Calibration Darkroom', 'Calibration & QC', 90, 'Ayesha Siddiqui', 'Operational');

  // Manufacturing Orders
  const insertMO = db.prepare(
    'INSERT INTO manufacturing_orders (id, mo_number, product_id, product_name, quantity, completed_qty, rejected_qty, workstation_id, priority, start_date, due_date, status, materials_consumed, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertMO.run('MO-01', 'MO-2026-101', 'PRD-01', 'LumenPro P2.5 Die-Cast Indoor Cabinet', 60, 60, 2, 'WS-05', 'High', '2026-11-22', '2026-11-29', 'Completed', 1, 'Batch fulfilled for Serena Corporate Ballroom wall');
  insertMO.run('MO-02', 'MO-2026-102', 'PRD-03', 'TitanWall P3.9 IP65 Outdoor Cabinet', 45, 0, 0, 'WS-04', 'Urgent', '2026-11-30', '2026-12-05', 'QC Pending', 1, 'In 72h thermal burn-in prior to chroma calibration');
  insertMO.run('MO-03', 'MO-2026-103', 'PRD-04', 'TourStage P4.8 Fast-Lock Rental Panel', 50, 0, 0, 'WS-01', 'High', '2026-12-01', '2026-12-08', 'In Progress', 1, 'Replenishing low stock fast-lock cabinets');
  insertMO.run('MO-04', 'MO-2026-104', 'PRD-02', 'LumenFine P1.9 Studio 4K Cabinet', 30, 0, 0, 'WS-01', 'Normal', '2026-12-03', '2026-12-12', 'Planned', 0, 'Scheduled for broadcast studio order');

  // Work Orders
  const insertWO = db.prepare(
    'INSERT INTO work_orders (id, wo_number, mo_id, mo_number, stage_name, workstation_id, workstation_name, assigned_operator, target_qty, completed_qty, progress_pct, status, started_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertWO.run('WO-01', 'WO-8801', 'MO-02', 'MO-2026-102', 'SMT Assembly', 'WS-01', 'High-Speed SMT Pick & Place Line A', 'Bilal Ahmed', 45, 45, 100, 'Completed', '2026-11-30 08:30', '2026-12-01 14:00');
  insertWO.run('WO-02', 'WO-8802', 'MO-02', 'MO-2026-102', 'Glue & Masking', 'WS-02', 'Automated Glue Potting & Silicone Masking', 'Hassan Raza', 45, 45, 100, 'Completed', '2026-12-01 15:00', '2026-12-02 09:00');
  insertWO.run('WO-03', 'WO-8803', 'MO-02', 'MO-2026-102', '72h Aging Burn-In', 'WS-04', '72-Hour Thermal Aging & Burn-In Rack', 'Faisal Mehmood', 45, 38, 84, 'Active', '2026-12-02 09:30', '');
  insertWO.run('WO-04', 'WO-8804', 'MO-03', 'MO-2026-103', 'SMT Assembly', 'WS-01', 'High-Speed SMT Pick & Place Line A', 'Usman Tariq', 50, 28, 56, 'Active', '2026-12-01 10:00', '');

  // QC Inspections
  const insertQC = db.prepare(
    'INSERT INTO qc_inspections (id, qc_number, mo_id, mo_number, product_id, product_name, inspector, inspected_qty, passed_qty, rejected_qty, dead_pixel_pass, color_uniformity_pass, burn_in_72h_pass, ip_seal_pass, status, notes, inspected_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertQC.run('QC-01', 'QC-2026-401', 'MO-01', 'MO-2026-101', 'PRD-01', 'LumenPro P2.5 Die-Cast Indoor Cabinet', 'Ayesha Siddiqui', 62, 60, 2, 1, 1, 1, 1, 'Passed with Notes', '2 cabinets flagged for minor SMD cold solder joint; routed to rework.', '2026-11-29 17:20');

  // Wastage Logs
  const insertWaste = db.prepare(
    'INSERT INTO wastage_logs (id, ticket_number, item_name, source_type, source_ref, qty, defect_type, disposition, estimated_loss, reported_by, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertWaste.run('WST-01', 'WST-301', 'LumenPro P2.5 Module PCB', 'QC Inspection', 'QC-2026-401', 2, 'Cold Solder / Dead Pixel Cluster', 'Rework', 14500, 'Ayesha Siddiqui', 'In Rework', '2026-11-29');
  insertWaste.run('WST-02', 'WST-302', 'Anti-Glare Silicone Mask', 'Encapsulation Line', 'MO-2026-102', 6, 'Mask Warping During Curing', 'Scrap', 3900, 'Hassan Raza', 'Closed', '2026-12-01');

  // Stock Movements
  const insertMov = db.prepare(
    'INSERT INTO stock_movements (id, movement_date, ref_code, item_type, item_id, item_name, movement_type, qty, balance_after, actor, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertMov.run('MOV-01', '2026-11-22', 'MO-2026-101', 'Raw Material', 'RM-04', 'NovaStar A8s Receiving Card', 'CONSUMPTION', 60, 110, 'Usman Tariq', 'Issued to SMT & Integration Line');
  insertMov.run('MOV-02', '2026-11-29', 'QC-2026-401', 'Finished Good', 'PRD-01', 'LumenPro P2.5 Die-Cast Indoor Cabinet', 'PRODUCTION_IN', 60, 145, 'Ayesha Siddiqui', 'QC released to Finished Goods Warehouse');
  insertMov.run('MOV-03', '2026-11-30', 'PO-2026-209', 'Raw Material', 'RM-01', 'NationStar SMD2121 RGB LED Reel (10k pcs)', 'PURCHASE_IN', 50, 180, 'Kamran Malik', 'GRN verified at Receiving Dock');
  insertMov.run('MOV-04', '2026-12-01', 'SO-2026-501', 'Finished Good', 'PRD-03', 'TitanWall P3.9 IP65 Outdoor Cabinet', 'SALES_OUT', 24, 92, 'Danish Raza', 'Dispatched to Atlas Digital Media');

  // Purchase Orders
  const insertPO = db.prepare(
    'INSERT INTO purchase_orders (id, po_number, supplier_id, supplier_name, raw_material_id, raw_material_name, qty, unit_cost, total_amount, expected_date, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertPO.run('PO-01', 'PO-2026-209', 'SUP-01', 'NationStar Optoelectronics Ltd', 'RM-01', 'NationStar SMD2121 RGB LED Reel (10k pcs)', 50, 8200, 410000, '2026-11-30', 'Received', '2026-11-24');
  insertPO.run('PO-02', 'PO-2026-212', 'SUP-02', 'NovaStar Tech Co.', 'RM-04', 'NovaStar A8s Receiving Card', 150, 9200, 1380000, '2026-12-06', 'Ordered', '2026-12-01');
  insertPO.run('PO-03', 'PO-2026-214', 'SUP-04', 'AluCast Precision Foundry', 'RM-07', 'Anti-Glare Matte Silicone Mask & Louvers', 300, 650, 195000, '2026-12-05', 'Ordered', '2026-12-02');

  // Customers
  const insertCust = db.prepare(
    'INSERT INTO customers (id, name, company_type, contact_person, phone, email, city, credit_limit, outstanding_balance, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertCust.run('CUS-01', 'Atlas Digital Media Pvt Ltd', 'DOOH Network', 'Zainab Hayat', '+92-300-8541200', 'procurement@atlasmedia.pk', 'Islamabad', 5000000, 1120000, 'Active');
  insertCust.run('CUS-02', 'Serena Hospitality Group', 'Corporate & Venues', 'Fawad Khan', '+92-51-2874000', 'av@serenahotels.pk', 'Islamabad', 4500000, 680000, 'Active');
  insertCust.run('CUS-03', 'Northstar Event Production', 'Rental & Touring', 'Imran Abbas', '+92-321-4091122', 'ops@northstarevents.pk', 'Lahore', 3500000, 0, 'Active');
  insertCust.run('CUS-04', 'Beacon Retail Flagships', 'Commercial Retail', 'Nadia Tariq', '+92-333-9182004', 'design@beaconretail.pk', 'Karachi', 2500000, 450000, 'Active');

  // Quotations
  const insertQT = db.prepare(
    'INSERT INTO quotations (id, quote_number, customer_id, customer_name, product_id, product_name, qty, sq_ft, unit_price, controller_fee, installation_fee, discount, total_amount, valid_until, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertQT.run('QT-01', 'QT-2026-711', 'CUS-04', 'Beacon Retail Flagships', 'PRD-06', 'AeroMesh P3.9-7.8 Transparent Glass Panel', 24, 129, 129000, 115000, 95000, 50000, 3256000, '2026-12-20', 'Sent', 'Storefront facade mesh with NovaStar VX1000');
  insertQT.run('QT-02', 'QT-2026-712', 'CUS-01', 'Atlas Digital Media Pvt Ltd', 'PRD-05', 'HighwayMax P6.6 High-Brightness Billboard', 18, 179, 142000, 145000, 180000, 0, 2881000, '2026-12-18', 'Approved', 'Expressway gantry LED pylon wall');

  // Sales Orders
  const insertSO = db.prepare(
    'INSERT INTO sales_orders (id, so_number, customer_id, customer_name, product_id, product_name, qty, unit_price, total_amount, delivery_date, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertSO.run('SO-01', 'SO-2026-501', 'CUS-01', 'Atlas Digital Media Pvt Ltd', 'PRD-03', 'TitanWall P3.9 IP65 Outdoor Cabinet', 24, 118000, 2832000, '2026-12-01', 'Delivered', 'Blue Area roadside digital totem installation', '2026-11-26');
  insertSO.run('SO-02', 'SO-2026-504', 'CUS-02', 'Serena Hospitality Group', 'PRD-01', 'LumenPro P2.5 Die-Cast Indoor Cabinet', 32, 68000, 2176000, '2026-12-07', 'Confirmed', 'Main conference hall 16:9 seamless wall', '2026-12-01');
  insertSO.run('SO-03', 'SO-2026-507', 'CUS-03', 'Northstar Event Production', 'PRD-04', 'TourStage P4.8 Fast-Lock Rental Panel', 40, 94000, 3760000, '2026-12-10', 'In Production', 'Waiting on MO-2026-103 completion', '2026-12-02');

  // Invoices & Payments
  const insertInv = db.prepare(
    'INSERT INTO invoices (id, invoice_number, so_id, customer_id, customer_name, issue_date, due_date, total_amount, paid_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertInv.run('INV-01', 'INV-2026-901', 'SO-01', 'CUS-01', 'Atlas Digital Media Pvt Ltd', '2026-11-28', '2026-12-15', 2832000, 1712000, 'Partial');
  insertInv.run('INV-02', 'INV-2026-904', 'SO-02', 'CUS-02', 'Serena Hospitality Group', '2026-12-01', '2026-12-20', 2176000, 1496000, 'Partial');
  insertInv.run('INV-03', 'INV-2026-906', 'SO-03', 'CUS-04', 'Beacon Retail Flagships', '2026-11-15', '2026-11-30', 450000, 0, 'Overdue');

  const insertPay = db.prepare(
    'INSERT INTO payments (id, payment_number, invoice_id, customer_name, amount, method, reference_no, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertPay.run('PAY-01', 'RCPT-4401', 'INV-01', 'Atlas Digital Media Pvt Ltd', 1712000, 'Bank Transfer', 'HBL-TXN-99214', '2026-11-29');
  insertPay.run('PAY-02', 'RCPT-4402', 'INV-02', 'Serena Hospitality Group', 1496000, 'Corporate Cheque', 'MCB-CHQ-4102', '2026-12-01');

  // POS Sales
  const insertPos = db.prepare(
    'INSERT INTO pos_sales (id, receipt_number, customer_name, items_json, subtotal, tax_amount, discount, total_amount, payment_method, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertPos.run(
    'POS-01',
    'CNTR-1001',
    'Walk-in Integrator (Lahore)',
    JSON.stringify([{ productId: 'PRD-01', name: 'LumenPro P2.5 Die-Cast Indoor Cabinet', qty: 4, unitPrice: 68000 }]),
    272000,
    43520,
    0,
    315520,
    'Bank Transfer',
    '2026-12-01 16:40'
  );

  // Expenses
  const insertExp = db.prepare(
    'INSERT INTO expenses (id, expense_number, category, description, amount, expense_date, vendor_or_payee, payment_status, approved_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertExp.run('EXP-01', 'EXP-2026-301', 'Factory Utilities', '3-Phase Industrial Electricity & Cleanroom HVAC (Nov)', 385000, '2026-11-30', 'IESCO Commercial', 'Paid', 'Danish Raza');
  insertExp.run('EXP-02', 'EXP-2026-302', 'Equipment Calibration', 'Konica Minolta Chroma Meter Annual Certification', 145000, '2026-11-27', 'Precision Optics Lab', 'Paid', 'Sana Farooq');
  insertExp.run('EXP-03', 'EXP-2026-303', 'Freight & Customs', 'Air Freight Clearance for NationStar SMD Reels', 218000, '2026-11-29', 'DHL Express Logistics', 'Pending', 'Danish Raza');
  insertExp.run('EXP-04', 'EXP-2026-304', 'SMT Maintenance', 'Reflow Oven Nitrogen Nozzle & Feeder Replacement', 96000, '2026-12-01', 'Yamaha SMT Service', 'Paid', 'Usman Tariq');

  // Employees
  const insertEmp = db.prepare(
    'INSERT INTO employees (id, emp_code, name, role_title, department, workstation_id, shift, phone, monthly_salary, overtime_allowance, attendance_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertEmp.run('EMP-01', 'LF-EMP-101', 'Usman Tariq', 'Senior Production Manager', 'SMT & Assembly', 'WS-01', 'Morning (08:00–16:00)', '+92-300-4411220', 185000, 12000, 'On Duty');
  insertEmp.run('EMP-02', 'LF-EMP-102', 'Ayesha Siddiqui', 'Lead Optical QC Engineer', 'Quality Assurance', 'WS-05', 'Morning (08:00–16:00)', '+92-321-5522331', 155000, 8500, 'On Duty');
  insertEmp.run('EMP-03', 'LF-EMP-103', 'Hassan Raza', 'Encapsulation Line Supervisor', 'Potting & Masking', 'WS-02', 'Morning (08:00–16:00)', '+92-333-8811902', 120000, 9000, 'On Duty');
  insertEmp.run('EMP-04', 'LF-EMP-104', 'Faisal Mehmood', 'Thermal Burn-In Technician', 'Aging & Testing', 'WS-04', 'Evening (16:00–00:00)', '+92-345-7710293', 98000, 14500, 'On Duty');
  insertEmp.run('EMP-05', 'LF-EMP-105', 'Kamran Malik', 'Warehouse & Materials Controller', 'Supply Chain', 'WS-03', 'Morning (08:00–16:00)', '+92-301-9920114', 112000, 4000, 'On Duty');

  // Audit Logs
  const insertAudit = db.prepare(
    'INSERT INTO audit_logs (id, timestamp, actor_name, actor_role, module, action, details) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  insertAudit.run('AUD-01', '2026-12-02 09:15', 'Ayesha Siddiqui', 'QC Inspector', 'Quality Control', 'Released QC-2026-401', '60 × LumenPro P2.5 added to finished goods; 2 flagged for rework');
  insertAudit.run('AUD-02', '2026-12-01 16:40', 'Danish Raza', 'Super Admin', 'Sales & Dispatch', 'Dispatched SO-2026-501', '24 × TitanWall P3.9 shipped to Atlas Digital Media');
  insertAudit.run('AUD-03', '2026-12-01 10:12', 'Usman Tariq', 'Production Manager', 'Manufacturing Orders', 'Started MO-2026-103', 'BOM raw materials reserved and deducted for 50 × TourStage P4.8');
}
