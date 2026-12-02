from fastapi import APIRouter
from app.api.v1.endpoints import (
    auth,
    dashboard,
    hr_security,
    inventory,
    production,
    products,
    sales_finance,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(dashboard.router)
api_router.include_router(products.router)
api_router.include_router(production.router)
api_router.include_router(inventory.router)
api_router.include_router(sales_finance.router)
api_router.include_router(hr_security.router)
