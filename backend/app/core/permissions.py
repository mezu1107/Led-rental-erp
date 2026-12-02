from fastapi import HTTPException, status

ROLE_PERMISSIONS: dict[str, list[str]] = {
    "Super Admin": ["*"],
    "Production Manager": [
        "dashboard", "products", "categories", "bom", "workstations",
        "manufacturing", "work_orders", "quality", "wastage",
        "warehouse", "raw_materials", "stock_movements", "employees", "reports",
    ],
    "Inventory Manager": [
        "dashboard", "products", "raw_materials", "warehouse",
        "stock_movements", "suppliers", "purchase_orders", "wastage", "reports",
    ],
    "QC Inspector": [
        "dashboard", "products", "manufacturing", "work_orders",
        "quality", "wastage", "reports",
    ],
    "Sales Officer": [
        "dashboard", "products", "categories", "customers",
        "quotations", "sales_orders", "pos", "invoices", "reports",
    ],
    "Accountant": [
        "dashboard", "customers", "invoices", "payments", "expenses",
        "suppliers", "purchase_orders", "employees", "reports", "audit_logs",
    ],
}


def ensure_permission(role: str, module_key: str) -> None:
    allowed = ROLE_PERMISSIONS.get(role, [])
    if "*" in allowed or module_key in allowed:
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=f"Role '{role}' is not authorized to access {module_key}",
    )
