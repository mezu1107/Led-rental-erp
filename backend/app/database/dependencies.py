from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client
from app.core.security import decode_access_token
from app.database.supabase import get_supabase_client

bearer_scheme = HTTPBearer(auto_error=False)


def get_db() -> Client:
    return get_supabase_client()


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, str]:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token missing",
        )
    payload = decode_access_token(credentials.credentials)
    if not payload or "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )
    return {
        "id": str(payload["sub"]),
        "name": str(payload.get("name", "")),
        "email": str(payload.get("email", "")),
        "role": str(payload.get("role", "")),
    }
