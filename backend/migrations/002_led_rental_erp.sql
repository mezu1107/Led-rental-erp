-- Non-destructive Supabase PostgreSQL migration for VisionTech LED Screen Rental ERP (22 Modules + POS + Products + Invoices)

CREATE TABLE IF NOT EXISTS app_settings (
  id INTEGER PRIMARY KEY,
  company_name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  address TEXT NOT NULL,
  tax_number TEXT NOT NULL,
  tax_rate_pct DOUBLE PRECISION NOT NULL DEFAULT 16,
  currency_symbol TEXT NOT NULL DEFAULT 'PKR',
  default_print_format TEXT NOT NULL DEFAULT 'A4',
  invoice_prefix TEXT NOT NULL DEFAULT 'INV',
  quotation_prefix TEXT NOT NULL DEFAULT 'QT',
  receipt_prefix TEXT NOT NULL DEFAULT 'RCPT',
  bank_details TEXT NOT NULL DEFAULT '',
  default_terms TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
  credit_limit DOUBLE PRECISION NOT NULL DEFAULT 2500000,
  outstanding_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at DATE NOT NULL DEFAULT CURRENT_DATE
);

ALTER TABLE products ADD COLUMN IF NOT EXISTS product_code TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS qr_code_value TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS rental_rate DOUBLE PRECISION DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_quantity INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS reserved_quantity INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS available_quantity INTEGER DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS availability_status TEXT DEFAULT 'Available';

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
  unit_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  condition_status TEXT NOT NULL DEFAULT 'Operational',
  last_checked_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  booking_number TEXT NOT NULL UNIQUE,
  event_name TEXT NOT NULL,
  client_id TEXT NOT NULL REFERENCES clients(id),
  client_name TEXT NOT NULL,
  venue TEXT NOT NULL,
  city TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  setup_date DATE NOT NULL,
  dismantle_date DATE NOT NULL,
  screen_width_ft DOUBLE PRECISION NOT NULL DEFAULT 20,
  screen_height_ft DOUBLE PRECISION NOT NULL DEFAULT 10,
  total_sqft DOUBLE PRECISION NOT NULL DEFAULT 200,
  total_panels INTEGER NOT NULL DEFAULT 80,
  vehicle_id TEXT NOT NULL DEFAULT '',
  vehicle_name TEXT NOT NULL DEFAULT '',
  lead_staff_id TEXT NOT NULL DEFAULT '',
  lead_staff_name TEXT NOT NULL DEFAULT '',
  total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  advance_paid DOUBLE PRECISION NOT NULL DEFAULT 0,
  balance_due DOUBLE PRECISION NOT NULL DEFAULT 0,
  qr_code_value TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Confirmed',
  notes TEXT NOT NULL DEFAULT '',
  created_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS booking_allocations (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  qty_allocated INTEGER NOT NULL,
  rental_days INTEGER NOT NULL DEFAULT 1,
  daily_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
  line_total DOUBLE PRECISION NOT NULL DEFAULT 0,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  dispatch_status TEXT NOT NULL DEFAULT 'Reserved',
  damaged_qty INTEGER NOT NULL DEFAULT 0,
  missing_qty INTEGER NOT NULL DEFAULT 0,
  return_notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS payment_vouchers (
  id TEXT PRIMARY KEY,
  voucher_number TEXT NOT NULL UNIQUE,
  payee_name TEXT NOT NULL,
  payee_type TEXT NOT NULL,
  category TEXT NOT NULL,
  booking_id TEXT NOT NULL DEFAULT '',
  booking_number TEXT NOT NULL DEFAULT '',
  voucher_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  approved_by TEXT NOT NULL DEFAULT '',
  qr_code_value TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Approved',
  created_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS event_expenses (
  id TEXT PRIMARY KEY,
  expense_code TEXT NOT NULL UNIQUE,
  booking_id TEXT NOT NULL DEFAULT '',
  booking_number TEXT NOT NULL DEFAULT '',
  event_name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  paid_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Approved',
  created_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS monthly_expenses (
  id TEXT PRIMARY KEY,
  expense_code TEXT NOT NULL UNIQUE,
  month_label TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  vendor TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  due_date DATE NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'Paid',
  created_at DATE NOT NULL DEFAULT CURRENT_DATE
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
  departure_date DATE NOT NULL,
  return_date DATE NOT NULL,
  distance_km INTEGER NOT NULL DEFAULT 0,
  fuel_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Scheduled',
  created_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS vehicle_maintenance (
  id TEXT PRIMARY KEY,
  maint_code TEXT NOT NULL UNIQUE,
  vehicle_number TEXT NOT NULL,
  service_type TEXT NOT NULL,
  workshop TEXT NOT NULL,
  service_date DATE NOT NULL,
  next_service_date DATE NOT NULL,
  cost DOUBLE PRECISION NOT NULL,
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
  base_salary DOUBLE PRECISION NOT NULL DEFAULT 0,
  daily_allowance DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS salaries (
  id TEXT PRIMARY KEY,
  payroll_code TEXT NOT NULL UNIQUE,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  staff_name TEXT NOT NULL,
  month_label TEXT NOT NULL,
  base_salary DOUBLE PRECISION NOT NULL,
  event_bonuses DOUBLE PRECISION NOT NULL DEFAULT 0,
  overtime_pay DOUBLE PRECISION NOT NULL DEFAULT 0,
  deductions DOUBLE PRECISION NOT NULL DEFAULT 0,
  net_salary DOUBLE PRECISION NOT NULL,
  payment_date DATE NOT NULL,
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
  estimated_sqft DOUBLE PRECISION NOT NULL DEFAULT 0,
  estimated_value DOUBLE PRECISION NOT NULL DEFAULT 0,
  event_date DATE NOT NULL,
  source TEXT NOT NULL DEFAULT 'Direct Inquiry',
  assigned_to TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'New',
  notes TEXT NOT NULL DEFAULT '',
  created_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS pos_transactions (
  id TEXT PRIMARY KEY,
  receipt_number TEXT NOT NULL UNIQUE,
  transaction_type TEXT NOT NULL DEFAULT 'Rental Counter',
  client_id TEXT NOT NULL DEFAULT '',
  client_name TEXT NOT NULL,
  booking_id TEXT NOT NULL DEFAULT '',
  rental_days INTEGER NOT NULL DEFAULT 1,
  items_json JSONB NOT NULL,
  subtotal DOUBLE PRECISION NOT NULL,
  discount DOUBLE PRECISION NOT NULL DEFAULT 0,
  tax_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_amount DOUBLE PRECISION NOT NULL,
  paid_amount DOUBLE PRECISION NOT NULL,
  remaining_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL,
  qr_code_value TEXT NOT NULL DEFAULT '',
  cashier_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS backup_snapshots (
  id TEXT PRIMARY KEY,
  snapshot_name TEXT NOT NULL,
  created_by TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  size_kb DOUBLE PRECISION NOT NULL DEFAULT 0,
  snapshot_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_updates (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL UNIQUE,
  release_date DATE NOT NULL,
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
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
