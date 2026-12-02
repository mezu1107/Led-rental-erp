import random
from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client
from app.core.permissions import ensure_permission
from app.database.dependencies import get_current_user, get_db
from app.repositories.erp_repository import ErpRepository
from app.schemas.erp import (
    ManufacturingOrderPayload,
    QcInspectionPayload,
    WastagePayload,
    WorkOrderPayload,
)
from app.services.erp_service import ErpService
from app.utils.helpers import gen_id, now_stamp, today_iso

router = APIRouter(tags=["Production & Quality"])


@router.get("/manufacturing-orders")
def list_mos(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).manufacturing_orders.list_all("start_date", desc=True)


@router.post("/manufacturing-orders", status_code=status.HTTP_201_CREATED)
def create_mo(payload: ManufacturingOrderPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "manufacturing")
    repo = ErpRepository(client)
    prod = repo.products.get_by_id(payload.product_id)
    if not prod:
        raise HTTPException(status_code=400, detail="Product not found")
    mo_num = f"MO-2026-{random.randint(200, 999)}"
    return repo.manufacturing_orders.insert({
        "id": gen_id("MO"),
        "mo_number": mo_num,
        "product_id": prod["id"],
        "product_name": prod["name"],
        "quantity": payload.quantity,
        "completed_qty": 0,
        "rejected_qty": 0,
        "workstation_id": payload.workstation_id,
        "priority": payload.priority,
        "start_date": payload.start_date or today_iso(),
        "due_date": payload.due_date or today_iso(),
        "status": "Planned",
        "materials_consumed": False,
        "notes": payload.notes,
    })


@router.post("/manufacturing-orders/{mo_id}/start")
def start_mo(mo_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "manufacturing")
    return ErpService(ErpRepository(client)).start_manufacturing_order(mo_id, user)


@router.put("/manufacturing-orders/{mo_id}")
def update_mo(mo_id: str, payload: ManufacturingOrderPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "manufacturing")
    return ErpRepository(client).manufacturing_orders.update(mo_id, payload.model_dump(exclude_none=True))


@router.delete("/manufacturing-orders/{mo_id}")
def delete_mo(mo_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "manufacturing")
    ErpRepository(client).manufacturing_orders.delete(mo_id)
    return {"deleted": mo_id}


@router.get("/work-orders")
def list_work_orders(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).work_orders.list_all("id", desc=True)


@router.post("/work-orders", status_code=status.HTTP_201_CREATED)
def create_work_order(payload: WorkOrderPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "work_orders")
    repo = ErpRepository(client)
    mo = repo.manufacturing_orders.get_by_id(payload.mo_id)
    ws = repo.workstations.get_by_id(payload.workstation_id)
    if not mo or not ws:
        raise HTTPException(status_code=400, detail="Valid MO and Workstation required")
    pct = round((payload.completed_qty / payload.target_qty) * 100) if payload.target_qty else 0
    return repo.work_orders.insert({
        "id": gen_id("WO"),
        "wo_number": f"WO-{random.randint(8900, 9999)}",
        "mo_id": mo["id"],
        "mo_number": mo["mo_number"],
        "stage_name": payload.stage_name,
        "workstation_id": ws["id"],
        "workstation_name": ws["name"],
        "assigned_operator": payload.assigned_operator,
        "target_qty": payload.target_qty,
        "completed_qty": payload.completed_qty,
        "progress_pct": pct,
        "status": payload.status,
        "started_at": now_stamp(),
        "completed_at": "",
    })


@router.put("/work-orders/{wo_id}")
def update_work_order(wo_id: str, payload: WorkOrderPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "work_orders")
    pct = round((payload.completed_qty / payload.target_qty) * 100) if payload.target_qty else 0
    return ErpRepository(client).work_orders.update(wo_id, {
        "stage_name": payload.stage_name,
        "assigned_operator": payload.assigned_operator,
        "target_qty": payload.target_qty,
        "completed_qty": payload.completed_qty,
        "progress_pct": pct,
        "status": payload.status,
    })


@router.delete("/work-orders/{wo_id}")
def delete_work_order(wo_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "work_orders")
    ErpRepository(client).work_orders.delete(wo_id)
    return {"deleted": wo_id}


@router.get("/quality-control")
def list_qc(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).qc_inspections.list_all("inspected_at", desc=True)


@router.post("/quality-control", status_code=status.HTTP_201_CREATED)
def create_qc(payload: QcInspectionPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "quality")
    return ErpService(ErpRepository(client)).record_qc_inspection(payload.model_dump(), user)


@router.delete("/quality-control/{qc_id}")
def delete_qc(qc_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "quality")
    ErpRepository(client).qc_inspections.delete(qc_id)
    return {"deleted": qc_id}


@router.get("/wastage")
def list_wastage(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).wastage_logs.list_all("created_at", desc=True)


@router.post("/wastage", status_code=status.HTTP_201_CREATED)
def create_wastage(payload: WastagePayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "wastage")
    return ErpRepository(client).wastage_logs.insert({
        "id": gen_id("WST"),
        "ticket_number": f"WST-{random.randint(350, 999)}",
        **payload.model_dump(),
        "created_at": today_iso(),
    })


@router.put("/wastage/{wst_id}")
def update_wastage(wst_id: str, payload: WastagePayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "wastage")
    return ErpRepository(client).wastage_logs.update(wst_id, payload.model_dump())


@router.delete("/wastage/{wst_id}")
def delete_wastage(wst_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "wastage")
    ErpRepository(client).wastage_logs.delete(wst_id)
    return {"deleted": wst_id}
