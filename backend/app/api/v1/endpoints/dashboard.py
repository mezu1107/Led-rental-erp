from fastapi import APIRouter, Depends
from supabase import Client
from app.database.dependencies import get_current_user, get_db
from app.repositories.erp_repository import ErpRepository
from app.services.erp_service import ErpService

router = APIRouter(tags=["Dashboard & Analytics"])


@router.get("/dashboard")
def get_dashboard(
    _user: dict[str, str] = Depends(get_current_user),
    client: Client = Depends(get_db),
):
    service = ErpService(ErpRepository(client))
    return service.get_dashboard_summary()


@router.get("/reports")
def get_reports(
    _user: dict[str, str] = Depends(get_current_user),
    client: Client = Depends(get_db),
):
    repo = ErpRepository(client)
    invoices = repo.invoices.list_all()
    pos_sales = repo.pos_sales.list_all()
    pos = repo.purchase_orders.list_all()
    expenses = repo.expenses.list_all()
    wastage = repo.wastage_logs.list_all()
    total_sales = sum(float(i["total_amount"]) for i in invoices) + sum(float(s["total_amount"]) for s in pos_sales)
    total_purchases = sum(float(p["total_amount"]) for p in pos)
    total_expenses = sum(float(e["amount"]) for e in expenses)
    total_wastage = sum(float(w["estimated_loss"]) for w in wastage)
    return {
        "summary": {
            "totalSales": total_sales,
            "totalPurchases": total_purchases,
            "totalExpenses": total_expenses,
            "totalWastageLoss": total_wastage,
            "netOperatingMargin": total_sales - total_expenses - total_wastage,
        },
        "productPerformance": repo.products.list_all(),
        "productionStats": repo.manufacturing_orders.list_all(),
    }
