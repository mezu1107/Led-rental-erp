from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client
from app.core.config import get_settings
from app.core.permissions import ROLE_PERMISSIONS
from app.core.security import create_access_token, hash_password, verify_password
from app.database.dependencies import get_current_user, get_db
from app.repositories.erp_repository import ErpRepository
from app.schemas.erp import ClaimAdminRequest, LoginRequest

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.get("/status")
def auth_status(client: Client = Depends(get_db)):
    settings = get_settings()
    if settings.erp_admin_passcode:
        return {"adminClaimed": True, "roles": list(ROLE_PERMISSIONS.keys())}
    repo = ErpRepository(client)
    cfg = repo.auth_config.get_by_id("1")
    return {"adminClaimed": bool(cfg and cfg.get("admin_claimed")), "roles": list(ROLE_PERMISSIONS.keys())}


@router.post("/claim", status_code=status.HTTP_201_CREATED)
def claim_admin(payload: ClaimAdminRequest, client: Client = Depends(get_db)):
    settings = get_settings()
    if settings.erp_admin_passcode:
        raise HTTPException(status_code=400, detail="Admin passcode is managed by environment settings")
    repo = ErpRepository(client)
    cfg = repo.auth_config.get_by_id("1")
    if cfg and cfg.get("admin_claimed"):
        raise HTTPException(status_code=400, detail="Super Admin credentials have already been claimed")
    email = str(payload.email or "danish.raza@lumenforge.io").lower()
    name = payload.name or "Danish Raza"
    hashed = hash_password(payload.password)
    repo.users.update("USR-001", {"name": name, "email": email, "password_hash": hashed, "status": "Active"})
    repo.auth_config.update("1", {"admin_claimed": True})
    user = {"id": "USR-001", "name": name, "email": email, "role": "Super Admin"}
    token = create_access_token({"sub": user["id"], "name": name, "email": email, "role": "Super Admin"})
    return {"token": token, "user": user, "permissions": ROLE_PERMISSIONS["Super Admin"]}


@router.post("/login")
def login(payload: LoginRequest, client: Client = Depends(get_db)):
    settings = get_settings()
    clean_email = str(payload.email).strip().lower()
    if settings.erp_admin_passcode and clean_email == "danish.raza@lumenforge.io":
        if payload.password != settings.erp_admin_passcode:
            raise HTTPException(status_code=401, detail="Invalid credentials")
        user = {"id": "USR-001", "name": "Danish Raza", "email": clean_email, "role": "Super Admin"}
        token = create_access_token({"sub": user["id"], **user})
        return {"token": token, "user": user, "permissions": ROLE_PERMISSIONS["Super Admin"]}

    repo = ErpRepository(client)
    row = repo.find_user_by_email(clean_email)
    if not row or row.get("status") != "Active" or not verify_password(payload.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    user = {"id": row["id"], "name": row["name"], "email": row["email"], "role": row["role"]}
    token = create_access_token({"sub": row["id"], **user})
    return {"token": token, "user": user, "permissions": ROLE_PERMISSIONS.get(row["role"], [])}


@router.get("/me")
def me(current_user: dict[str, str] = Depends(get_current_user)):
    return {"user": current_user, "permissions": ROLE_PERMISSIONS.get(current_user["role"], [])}
