from typing import Any
from supabase import Client
from app.models.entities import TABLES
from app.repositories.base import BaseSupabaseRepository


class ErpRepository:
    def __init__(self, client: Client):
        self.client = client
        self.categories = BaseSupabaseRepository(client, TABLES.CATEGORIES)
        self.products = BaseSupabaseRepository(client, TABLES.PRODUCTS)
        self.raw_materials = BaseSupabaseRepository(client, TABLES.RAW_MATERIALS)
        self.bom_items = BaseSupabaseRepository(client, TABLES.BOM_ITEMS)
        self.workstations = BaseSupabaseRepository(client, TABLES.WORKSTATIONS)
        self.manufacturing_orders = BaseSupabaseRepository(client, TABLES.MANUFACTURING_ORDERS)
        self.work_orders = BaseSupabaseRepository(client, TABLES.WORK_ORDERS)
        self.qc_inspections = BaseSupabaseRepository(client, TABLES.QC_INSPECTIONS)
        self.wastage_logs = BaseSupabaseRepository(client, TABLES.WASTAGE_LOGS)
        self.stock_movements = BaseSupabaseRepository(client, TABLES.STOCK_MOVEMENTS)
        self.suppliers = BaseSupabaseRepository(client, TABLES.SUPPLIERS)
        self.purchase_orders = BaseSupabaseRepository(client, TABLES.PURCHASE_ORDERS)
        self.customers = BaseSupabaseRepository(client, TABLES.CUSTOMERS)
        self.quotations = BaseSupabaseRepository(client, TABLES.QUOTATIONS)
        self.sales_orders = BaseSupabaseRepository(client, TABLES.SALES_ORDERS)
        self.invoices = BaseSupabaseRepository(client, TABLES.INVOICES)
        self.payments = BaseSupabaseRepository(client, TABLES.PAYMENTS)
        self.pos_sales = BaseSupabaseRepository(client, TABLES.POS_SALES)
        self.expenses = BaseSupabaseRepository(client, TABLES.EXPENSES)
        self.employees = BaseSupabaseRepository(client, TABLES.EMPLOYEES)
        self.users = BaseSupabaseRepository(client, TABLES.SYSTEM_USERS)
        self.audit_logs = BaseSupabaseRepository(client, TABLES.AUDIT_LOGS)
        self.auth_config = BaseSupabaseRepository(client, TABLES.AUTH_CONFIG)

    def find_bom_for_product(self, product_id: str) -> list[dict[str, Any]]:
        resp = self.client.table(TABLES.BOM_ITEMS).select("*").eq("product_id", product_id).execute()
        return resp.data or []

    def find_user_by_email(self, email: str) -> dict[str, Any] | None:
        resp = self.client.table(TABLES.SYSTEM_USERS).select("*").ilike("email", email.strip()).limit(1).execute()
        return resp.data[0] if resp.data else None
