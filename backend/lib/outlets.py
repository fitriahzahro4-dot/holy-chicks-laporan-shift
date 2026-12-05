"""Outlets (fixed list) and employees (each with their own PIN, managed by the owner)."""

import uuid

from fastapi import HTTPException

from lib.auth import get_settings_doc, hash_pin
from lib.db import db

OUTLETS: list[dict] = [
    {"code": "SDG", "nama": "HC SDG"},
    {"code": "PDW", "nama": "HC PDW"},
    {"code": "CBR", "nama": "HC Cibiru"},
]
OUTLET_NAMA = {o["code"]: o["nama"] for o in OUTLETS}
DEFAULT_EMPLOYEE_PINS = ["1111", "2222", "3333", "4444", "5555", "6666"]


def check_outlet(code: str | None) -> str:
    if code not in OUTLET_NAMA:
        raise HTTPException(400, "Pilih outlet terlebih dahulu")
    return code  # type: ignore[return-value]


def outlet_filter(outlet: str | None) -> dict:
    return {"outlet": outlet} if outlet and outlet != "all" else {}


async def ensure_employees() -> None:
    if await db.employees.count_documents({}):
        return
    docs = [{"id": str(uuid.uuid4()), "nama": f"Karyawan {i + 1}", "pin_hash": hash_pin(p), "aktif": True, "urutan": i}
            for i, p in enumerate(DEFAULT_EMPLOYEE_PINS)]
    await db.employees.insert_many(docs)


async def pin_in_use(pin: str, exclude_id: str | None = None) -> bool:
    h = hash_pin(pin)
    s = await get_settings_doc()
    if h == s["pins"]["pemilik"]:
        return True
    q: dict = {"pin_hash": h}
    if exclude_id:
        q["id"] = {"$ne": exclude_id}
    return bool(await db.employees.find_one(q))
