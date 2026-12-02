import secrets
from datetime import datetime, timezone


def gen_id(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(3).upper()}"


def today_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def now_stamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M")
