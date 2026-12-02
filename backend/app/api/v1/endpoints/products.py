from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client
from app.core.permissions import ensure_permission
from app.database.dependencies import get_current_user, get_db
from app.repositories.erp_repository import ErpRepository
from app.schemas.erp import BomItemPayload, CategoryPayload, ProductPayload, WorkstationPayload
from app.services.erp_service import ErpService
from app.utils.helpers import gen_id

router = APIRouter(tags=["Products & Engineering"])


@router.get("/categories")
def list_categories(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).categories.list_all("id")


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def create_category(payload: CategoryPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "categories")
    repo = ErpRepository(client)
    row = repo.categories.insert({"id": gen_id("CAT"), **payload.model_dump()})
    ErpService(repo).log_audit(user, "Categories", f"Created {row['id']}", payload.name)
    return row


@router.put("/categories/{cat_id}")
def update_category(cat_id: str, payload: CategoryPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "categories")
    repo = ErpRepository(client)
    updated = repo.categories.update(cat_id, payload.model_dump())
    if not updated:
        raise HTTPException(status_code=404, detail="Category not found")
    ErpService(repo).log_audit(user, "Categories", f"Updated {cat_id}", payload.name)
    return updated


@router.delete("/categories/{cat_id}")
def delete_category(cat_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "categories")
    repo = ErpRepository(client)
    repo.categories.delete(cat_id)
    ErpService(repo).log_audit(user, "Categories", f"Deleted {cat_id}", "Removed")
    return {"deleted": cat_id}


@router.get("/products")
def list_products(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).products.list_all("id")


@router.post("/products", status_code=status.HTTP_201_CREATED)
def create_product(payload: ProductPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "products")
    repo = ErpRepository(client)
    cat = repo.categories.get_by_id(payload.category_id)
    data = payload.model_dump()
    data["id"] = gen_id("PRD")
    data["category_name"] = cat["name"] if cat else "LED Cabinet Series"
    data["status"] = "Low Stock" if payload.finished_stock <= payload.reorder_level else payload.status
    row = repo.products.insert(data)
    ErpService(repo).log_audit(user, "LED Products", f"Created {row['id']}", payload.name)
    return row


@router.put("/products/{prod_id}")
def update_product(prod_id: str, payload: ProductPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "products")
    repo = ErpRepository(client)
    cat = repo.categories.get_by_id(payload.category_id)
    data = payload.model_dump()
    data["category_name"] = cat["name"] if cat else "LED Cabinet Series"
    data["status"] = "Low Stock" if payload.finished_stock <= payload.reorder_level else payload.status
    updated = repo.products.update(prod_id, data)
    if not updated:
        raise HTTPException(status_code=404, detail="Product not found")
    ErpService(repo).log_audit(user, "LED Products", f"Updated {prod_id}", payload.name)
    return updated


@router.delete("/products/{prod_id}")
def delete_product(prod_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "products")
    repo = ErpRepository(client)
    repo.products.delete(prod_id)
    ErpService(repo).log_audit(user, "LED Products", f"Deleted {prod_id}", "Removed")
    return {"deleted": prod_id}


@router.get("/bom")
def list_bom(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).bom_items.list_all("id")


@router.post("/bom", status_code=status.HTTP_201_CREATED)
def create_bom(payload: BomItemPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "bom")
    repo = ErpRepository(client)
    row = repo.bom_items.insert({"id": gen_id("BOM"), **payload.model_dump()})
    ErpService(repo).log_audit(user, "BOM", f"Created {row['id']}", f"{payload.product_id} <- {payload.raw_material_id}")
    return row


@router.put("/bom/{bom_id}")
def update_bom(bom_id: str, payload: BomItemPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "bom")
    repo = ErpRepository(client)
    updated = repo.bom_items.update(bom_id, payload.model_dump())
    if not updated:
        raise HTTPException(status_code=404, detail="BOM item not found")
    return updated


@router.delete("/bom/{bom_id}")
def delete_bom(bom_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "bom")
    ErpRepository(client).bom_items.delete(bom_id)
    return {"deleted": bom_id}


@router.get("/workstations")
def list_workstations(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).workstations.list_all("code")


@router.post("/workstations", status_code=status.HTTP_201_CREATED)
def create_workstation(payload: WorkstationPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "workstations")
    return ErpRepository(client).workstations.insert({"id": gen_id("WS"), **payload.model_dump()})


@router.put("/workstations/{ws_id}")
def update_workstation(ws_id: str, payload: WorkstationPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "workstations")
    return ErpRepository(client).workstations.update(ws_id, payload.model_dump())


@router.delete("/workstations/{ws_id}")
def delete_workstation(ws_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "workstations")
    ErpRepository(client).workstations.delete(ws_id)
    return {"deleted": ws_id}
