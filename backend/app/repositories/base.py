from typing import Any
from supabase import Client


class BaseSupabaseRepository:
    def __init__(self, client: Client, table_name: str):
        self.client = client
        self.table_name = table_name

    def list_all(self, order_by: str | None = None, desc: bool = False) -> list[dict[str, Any]]:
        query = self.client.table(self.table_name).select("*")
        if order_by:
            query = query.order(order_by, desc=desc)
        return query.execute().data or []

    def get_by_id(self, record_id: str) -> dict[str, Any] | None:
        resp = self.client.table(self.table_name).select("*").eq("id", record_id).limit(1).execute()
        return resp.data[0] if resp.data else None

    def insert(self, payload: dict[str, Any]) -> dict[str, Any]:
        resp = self.client.table(self.table_name).insert(payload).execute()
        return resp.data[0]

    def update(self, record_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        resp = self.client.table(self.table_name).update(payload).eq("id", record_id).execute()
        return resp.data[0] if resp.data else None

    def delete(self, record_id: str) -> None:
        self.client.table(self.table_name).delete().eq("id", record_id).execute()
