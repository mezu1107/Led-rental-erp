-- LumenForge LED Manufacturing ERP — PostgreSQL / Supabase Migration (22 Modules)
-- Safe idempotent migration (CREATE TABLE IF NOT EXISTS)

CREATE TABLE IF NOT EXISTS auth_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  admin_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
  category_id TEXT NOT NULL REFERENCES categories(id) ON UPDATE CASCADE,
  category_name TEXT NOT NULL,
  pitch TEXT NOT NULL,
  brightness_nits INTEGER NOT NULL,
  refresh_rate_hz INTEGER NOT NULL,
  resolution TEXT NOT NULL,
  cabinet_size TEXT NOT NULL,
  unit_price NUMERIC(14, 2) NOT NULL,
  manufacturing_cost NUMERIC(14, 2) NOT NULL,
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
  rating NUMERIC(3, 1) NOT NULL DEFAULT 4.5,
  payable_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS raw_materials (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  qty_on_hand NUMERIC(14, 2) NOT NULL DEFAULT 0,
  reorder_level NUMERIC(14, 2) NOT NULL DEFAULT 50,
  unit_cost NUMERIC(14, 2) NOT NULL,
  warehouse_bin TEXT NOT NULL,
  supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'In Stock'
);

CREATE TABLE IF NOT EXISTS bom_items (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  raw_material_id TEXT NOT NULL REFERENCES raw_materials(id) ON DELETE RESTRICT,
  qty_per_unit NUMERIC(12, 2) NOT NULL,
  scrap_factor_pct NUMERIC(5, 2) NOT NULL DEFAULT 2,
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
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  completed_qty INTEGER NOT NULL DEFAULT 0,
  rejected_qty INTEGER NOT NULL DEFAULT 0,
  workstation_id TEXT REFERENCES workstations(id) ON DELETE SET NULL,
  priority TEXT NOT NULL DEFAULT 'Normal',
  start_date DATE NOT NULL,
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Planned',
  materials_consumed BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS work_orders (
  id TEXT PRIMARY KEY,
  wo_number TEXT NOT NULL UNIQUE,
  mo_id TEXT NOT NULL REFERENCES manufacturing_orders(id) ON DELETE CASCADE,
  mo_number TEXT NOT NULL,
  stage_name TEXT NOT NULL,
  workstation_id TEXT NOT NULL REFERENCES workstations(id) ON DELETE RESTRICT,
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
  mo_id TEXT NOT NULL REFERENCES manufacturing_orders(id) ON DELETE CASCADE,
  mo_number TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  inspector TEXT NOT NULL,
  inspected_qty INTEGER NOT NULL,
  passed_qty INTEGER NOT NULL,
  rejected_qty INTEGER NOT NULL,
  dead_pixel_pass BOOLEAN NOT NULL DEFAULT TRUE,
  color_uniformity_pass BOOLEAN NOT NULL DEFAULT TRUE,
  burn_in_72h_pass BOOLEAN NOT NULL DEFAULT TRUE,
  ip_seal_pass BOOLEAN NOT NULL DEFAULT TRUE,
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
  estimated_loss NUMERIC(14, 2) NOT NULL,
  reported_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open',
  created_at DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  movement_date DATE NOT NULL,
  ref_code TEXT NOT NULL,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  movement_type TEXT NOT NULL,
  qty NUMERIC(14, 2) NOT NULL,
  balance_after NUMERIC(14, 2) NOT NULL,
  actor TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  po_number TEXT NOT NULL UNIQUE,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  supplier_name TEXT NOT NULL,
  raw_material_id TEXT NOT NULL REFERENCES raw_materials(id) ON DELETE RESTRICT,
  raw_material_name TEXT NOT NULL,
  qty NUMERIC(14, 2) NOT NULL,
  unit_cost NUMERIC(14, 2) NOT NULL,
  total_amount NUMERIC(14, 2) NOT NULL,
  expected_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Ordered',
  created_at DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company_type TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  city TEXT NOT NULL,
  credit_limit NUMERIC(14, 2) NOT NULL DEFAULT 1000000,
  outstanding_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS quotations (
  id TEXT PRIMARY KEY,
  quote_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  qty INTEGER NOT NULL,
  sq_ft NUMERIC(10, 2) NOT NULL,
  unit_price NUMERIC(14, 2) NOT NULL,
  controller_fee NUMERIC(14, 2) NOT NULL DEFAULT 0,
  installation_fee NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14, 2) NOT NULL,
  valid_until DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Sent',
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS sales_orders (
  id TEXT PRIMARY KEY,
  so_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  qty INTEGER NOT NULL,
  unit_price NUMERIC(14, 2) NOT NULL,
  total_amount NUMERIC(14, 2) NOT NULL,
  delivery_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Confirmed',
  notes TEXT NOT NULL DEFAULT '',
  created_at DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  so_id TEXT NOT NULL,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  total_amount NUMERIC(14, 2) NOT NULL,
  paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Unpaid'
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  payment_number TEXT NOT NULL UNIQUE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL,
  method TEXT NOT NULL,
  reference_no TEXT NOT NULL,
  paid_at DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS pos_sales (
  id TEXT PRIMARY KEY,
  receipt_number TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  items_json JSONB NOT NULL,
  subtotal NUMERIC(14, 2) NOT NULL,
  tax_amount NUMERIC(14, 2) NOT NULL,
  discount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14, 2) NOT NULL,
  payment_method TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  expense_number TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL,
  expense_date DATE NOT NULL,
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
  workstation_id TEXT REFERENCES workstations(id) ON DELETE SET NULL,
  shift TEXT NOT NULL,
  phone TEXT NOT NULL,
  monthly_salary NUMERIC(14, 2) NOT NULL,
  overtime_allowance NUMERIC(14, 2) NOT NULL DEFAULT 0,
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
