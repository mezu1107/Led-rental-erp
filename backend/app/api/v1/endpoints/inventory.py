import random
from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client
from app.core.permissions import ensure_permission
from app.database.dependencies import get_current_user, get_db
from app.repositories.erp_repository import ErpRepository
from app.schemas.erp import (
    PurchaseOrderPayload,
    RawMaterialPayload,
    SupplierPayload,
    WarehouseAdjustPayload,
)
from app.services.erp_service import ErpService
from app.utils.helpers import gen_id, today_iso

router = APIRouter(tags=["Inventory & Supply Chain"])


@router.get("/raw-materials")
def list_raw_materials(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).raw_materials.list_all("id")


@router.post("/raw-materials", status_code=status.HTTP_201_CREATED)
def create_raw_material(payload: RawMaterialPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "raw_materials")
    data = payload.model_dump()
    data["id"] = gen_id("RM")
    data["status"] = "Low Stock" if payload.qty_on_hand <= payload.reorder_level else "In Stock"
    return ErpRepository(client).raw_materials.insert(data)


@router.put("/raw-materials/{rm_id}")
def update_raw_material(rm_id: str, payload: RawMaterialPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "raw_materials")
    data = payload.model_dump()
    data["status"] = "Low Stock" if payload.qty_on_hand <= payload.reorder_level else "In Stock"
    return ErpRepository(client).raw_materials.update(rm_id, data)


@router.delete("/raw-materials/{rm_id}")
def delete_raw_material(rm_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "raw_materials")
    ErpRepository(client).raw_materials.delete(rm_id)
    return {"deleted": rm_id}


@router.get("/warehouse")
def list_warehouse(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).products.list_all("id")


@router.post("/warehouse/adjust", status_code=status.HTTP_201_CREATED)
def adjust_warehouse(payload: WarehouseAdjustPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "warehouse")
    repo = ErpRepository(client)
    if payload.item_type == "Finished Good":
        prod = repo.products.get_by_id(payload.item_id)
        if not prod:
            raise HTTPException(status_code=404, detail="Product not found")
        next_qty = int(prod["finished_stock"]) + int(payload.qty) if payload.adjustment_type == "IN" else max(0, int(prod["finished_stock"]) - int(payload.qty))
        repo.products.update(prod["id"], {"finished_stock": next_qty})
        repo.stock_movements.insert({
            "id": gen_id("MOV"),
            "movement_date": today_iso(),
            "ref_code": payload.ref_code or "ADJ-WH",
            "item_type": "Finished Good",
            "item_id": prod["id"],
            "item_name": prod["name"],
            "movement_type": "ADJUSTMENT_IN" if payload.adjustment_type == "IN" else "ADJUSTMENT_OUT",
            "qty": payload.qty,
            "balance_after": next_qty,
            "actor": user["name"],
            "notes": payload.notes or "Manual adjustment",
        })
        return {"balance": next_qty}
    rm = repo.raw_materials.get_by_id(payload.item_id)
    if not rm:
        raise HTTPException(status_code=404, detail="Raw material not found")
    next_qty = float(rm["qty_on_hand"]) + float(payload.qty) if payload.adjustment_type == "IN" else max(0.0, float(rm["qty_on_hand"]) - float(payload.qty))
    repo.raw_materials.update(rm["id"], {"qty_on_hand": next_qty})
    return {"balance": next_qty}


@router.get("/stock-movements")
def list_stock_movements(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).stock_movements.list_all("movement_date", desc=True)


@router.delete("/stock-movements/{mov_id}")
def delete_stock_movement(mov_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "stock_movements")
    ErpRepository(client).stock_movements.delete(mov_id)
    return {"deleted": mov_id}


@router.get("/suppliers")
def list_suppliers(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).suppliers.list_all("id")


@router.post("/suppliers", status_code=status.HTTP_201_CREATED)
def create_supplier(payload: SupplierPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "suppliers")
    return ErpRepository(client).suppliers.insert({"id": gen_id("SUP"), **payload.model_dump()})


@router.put("/suppliers/{sup_id}")
def update_supplier(sup_id: str, payload: SupplierPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "suppliers")
    return ErpRepository(client).suppliers.update(sup_id, payload.model_dump())


@router.delete("/suppliers/{sup_id}")
def delete_supplier(sup_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "suppliers")
    ErpRepository(client).suppliers.delete(sup_id)
    return {"deleted": sup_id}


@router.get("/purchase-orders")
def list_purchase_orders(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).purchase_orders.list_all("created_at", desc=True)


@router.post("/purchase-orders", status_code=status.HTTP_201_CREATED)
def create_po(payload: PurchaseOrderPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "purchase_orders")
    repo = ErpRepository(client)
    sup = repo.suppliers.get_by_id(payload.supplier_id)
    rm = repo.raw_materials.get_by_id(payload.raw_material_id)
    if not sup or not rm:
        raise HTTPException(status_code=400, detail="Valid supplier and raw material required")
    return repo.purchase_orders.insert({
        "id": gen_id("PO"),
        "po_number": f"PO-2026-{random.randint(220, 999)}",
        "supplier_id": sup["id"],
        "supplier_name": sup["name"],
        "raw_material_id": rm["id"],
        "raw_material_name": rm["name"],
        "qty": payload.qty,
        "unit_cost": payload.unit_cost,
        "total_amount": payload.qty * payload.unit_cost,
        "expected_date": payload.expected_date or today_iso(),
        "status": "Ordered",
        "created_at": today_iso(),
    })


@router.post("/purchase-orders/{po_id}/receive")
def receive_po(po_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "purchase_orders")
    return ErpService(ErpRepository(client)).receive_purchase_order(po_id, user)


@router.delete("/purchase-orders/{po_id}")
def delete_po(po_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "purchase_orders")
    ErpRepository(client).purchase_orders.delete(po_id)
    return {"deleted": po_id}
