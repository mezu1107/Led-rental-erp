from dataclasses import dataclass


@dataclass
class TableRegistry:
    CATEGORIES: str = "categories"
    PRODUCTS: str = "products"
    RAW_MATERIALS: str = "raw_materials"
    BOM_ITEMS: str = "bom_items"
    WORKSTATIONS: str = "workstations"
    MANUFACTURING_ORDERS: str = "manufacturing_orders"
    WORK_ORDERS: str = "work_orders"
    QC_INSPECTIONS: str = "qc_inspections"
    WASTAGE_LOGS: str = "wastage_logs"
    STOCK_MOVEMENTS: str = "stock_movements"
    SUPPLIERS: str = "suppliers"
    PURCHASE_ORDERS: str = "purchase_orders"
    CUSTOMERS: str = "customers"
    QUOTATIONS: str = "quotations"
    SALES_ORDERS: str = "sales_orders"
    INVOICES: str = "invoices"
    PAYMENTS: str = "payments"
    POS_SALES: str = "pos_sales"
    EXPENSES: str = "expenses"
    EMPLOYEES: str = "employees"
    SYSTEM_USERS: str = "system_users"
    AUDIT_LOGS: str = "audit_logs"
    AUTH_CONFIG: str = "auth_config"


TABLES = TableRegistry()
