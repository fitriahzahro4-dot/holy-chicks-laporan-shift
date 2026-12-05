"""Google Sheets access through Emergent connectors (token stays in backend memory only)."""

import os
import time
from datetime import datetime
from urllib.parse import quote

import httpx

CONNECTORS_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
SHEETS = "https://sheets.googleapis.com/v4/spreadsheets"
_tokens: dict[str, tuple[str, float]] = {}


class ConnectorError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def _expiry(expires_at: str | None) -> float:
    try:
        return datetime.fromisoformat(expires_at.replace("Z", "+00:00")).timestamp()  # type: ignore[union-attr]
    except (AttributeError, ValueError):
        return time.time() + 300


async def provider_token(connection_id: str, fresh: bool = False) -> str:
    token, expires = _tokens.get(connection_id, ("", 0.0))
    if token and not fresh and time.time() < expires - 60:
        return token
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.post(
            CONNECTORS_BASE.rstrip("/") + "/connectors/v2/access-token",
            headers={"Authorization": f"Bearer {os.environ['EMERGENT_LLM_KEY']}"},
            json={"connection_id": connection_id},
        )
    body = r.json()
    if r.status_code != 200:
        raise ConnectorError(body.get("code", "provider_error"), body.get("message", r.text))
    _tokens[connection_id] = (body["access_token"], _expiry(body.get("expires_at")))
    return body["access_token"]


async def call_provider(connection_id: str, method: str, url: str, **kwargs) -> httpx.Response:
    r: httpx.Response | None = None
    for fresh in (False, True):
        token = await provider_token(connection_id, fresh=fresh)
        async with httpx.AsyncClient(timeout=60) as client:
            r = await client.request(method, url, headers={"Authorization": f"Bearer {token}"}, **kwargs)
        if r.status_code != 401:
            return r
    assert r is not None
    return r


def conn_id() -> str:
    return os.environ["GOOGLE_SHEETS_CONNECTION_ID"]


def sheet_id() -> str:
    return os.environ["SPREADSHEET_ID"]


async def sheets_call(method: str, path: str = "", **kwargs) -> dict:
    r = await call_provider(conn_id(), method, f"{SHEETS}/{sheet_id()}{path}", **kwargs)
    if r.status_code >= 400:
        raise ConnectorError("provider_error", f"Google Sheets {r.status_code}: {r.text[:300]}")
    return r.json() if r.content else {}


def rng(tab: str, a1: str = "") -> str:
    name = "'" + tab.replace("'", "''") + "'"
    return quote(name + ("!" + a1 if a1 else ""), safe="")


async def list_tabs() -> list[dict]:
    data = await sheets_call("GET", params={"fields": "sheets.properties"})
    return [s["properties"] for s in data.get("sheets", [])]


async def read_values(tab: str, a1: str = "", render: str = "UNFORMATTED_VALUE") -> list[list]:
    data = await sheets_call("GET", f"/values/{rng(tab, a1)}", params={"valueRenderOption": render, "dateTimeRenderOption": "FORMATTED_STRING"})
    return data.get("values", [])
