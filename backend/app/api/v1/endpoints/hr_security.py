import random
from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client
from app.core.permissions import ROLE_PERMISSIONS, ensure_permission
from app.core.security import hash_password
from app.database.dependencies import get_current_user, get_db
from app.repositories.erp_repository import ErpRepository
from app.schemas.erp import CreateUserPayload, EmployeePayload, UpdateUserPayload
from app.services.erp_service import ErpService
from app.utils.helpers import gen_id

router = APIRouter(tags=["HR & Security"])


@router.get("/employees")
def list_employees(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).employees.list_all("emp_code")


@router.post("/employees", status_code=status.HTTP_201_CREATED)
def create_employee(payload: EmployeePayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "employees")
    return ErpRepository(client).employees.insert({
        "id": gen_id("EMP"),
        "emp_code": f"LF-EMP-{random.randint(110, 999)}",
        **payload.model_dump(),
    })


@router.put("/employees/{emp_id}")
def update_employee(emp_id: str, payload: EmployeePayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "employees")
    return ErpRepository(client).employees.update(emp_id, payload.model_dump())


@router.delete("/employees/{emp_id}")
def delete_employee(emp_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "employees")
    ErpRepository(client).employees.delete(emp_id)
    return {"deleted": emp_id}


@router.get("/users")
def list_users(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    rows = ErpRepository(client).users.list_all("id")
    return [{k: v for k, v in r.items() if k != "password_hash"} for r in rows]


@router.post("/users", status_code=status.HTTP_201_CREATED)
def create_user(payload: CreateUserPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "users")
    repo = ErpRepository(client)
    row = repo.users.insert({
        "id": gen_id("USR"),
        "name": payload.name,
        "email": str(payload.email).lower(),
        "role": payload.role,
        "password_hash": hash_password(payload.password),
        "status": "Active",
    })
    ErpService(repo).log_audit(user, "Security", f"Invited user {payload.name}", payload.role)
    return {k: v for k, v in row.items() if k != "password_hash"}


@router.put("/users/{user_id}")
def update_user(user_id: str, payload: UpdateUserPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "users")
    repo = ErpRepository(client)
    patch = {k: v for k, v in payload.model_dump().items() if v is not None}
    updated = repo.users.update(user_id, patch)
    if not updated:
        raise HTTPException(status_code=404, detail="User not found")
    return {k: v for k, v in updated.items() if k != "password_hash"}


@router.delete("/users/{user_id}")
def delete_user(user_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "users")
    if user_id == "USR-001":
        raise HTTPException(status_code=409, detail="Cannot delete primary Super Admin")
    ErpRepository(client).users.delete(user_id)
    return {"deleted": user_id}


@router.get("/roles-matrix")
def roles_matrix(_user: dict[str, str] = Depends(get_current_user)):
    return ROLE_PERMISSIONS


@router.get("/audit-logs")
def list_audit_logs(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).audit_logs.list_all("timestamp", desc=True)
