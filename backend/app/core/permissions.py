from fastapi import HTTPException, status

ROLE_PERMISSIONS: dict[str, list[str]] = {
    "Super Admin": ["*"],
    "Operations Manager": [
        "dashboard", "bookings", "clients", "leads", "products", "inventory",
        "trips", "vehicle_maintenance", "staff", "quotations", "invoices",
        "printing", "reports",
    ],
    "POS & Sales Officer": [
        "dashboard", "pos", "bookings", "clients", "leads", "products",
        "inventory", "quotations", "invoices", "payments", "printing",
    ],
    "Finance & Accounts": [
        "dashboard", "clients", "payments", "vouchers", "event_expenses",
        "monthly_expenses", "salaries", "quotations", "invoices", "reports",
        "printing", "excel_backup",
    ],
    "Fleet & Logistics": [
        "dashboard", "bookings", "products", "inventory", "trips",
        "vehicle_maintenance", "event_expenses", "printing",
    ],
    "HR & Payroll": ["dashboard", "staff", "salaries", "event_expenses", "reports"],
}


def ensure_permission(role: str, module_key: str) -> None:
    allowed = ROLE_PERMISSIONS.get(role, [])
    if "*" in allowed or module_key in allowed:
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=f"Role '{role}' is not authorized to access {module_key}",
    )
