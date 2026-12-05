"""PIN sessions (httpOnly cookie) + app settings stored in Mongo."""

import hashlib
import os
import secrets
from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Request

from lib.calc import DEFAULT_PRICES, DEFAULT_RULES
from lib.db import db

COOKIE = "mc_session"
DEFAULT_PINS = {"pemilik": "8888"}


def hash_pin(pin: str) -> str:
    return hashlib.sha256(("morechicken:" + pin).encode()).hexdigest()


async def get_settings_doc() -> dict:
    doc = await db.settings.find_one({"_id": "main"})
    if not doc:
        doc = {
            "_id": "main",
            "harga": dict(DEFAULT_PRICES),
            "aturan": dict(DEFAULT_RULES),
            "pins": {k: hash_pin(v) for k, v in DEFAULT_PINS.items()},
        }
        await db.settings.update_one({"_id": "main"}, {"$setOnInsert": doc}, upsert=True)
        doc = await db.settings.find_one({"_id": "main"}) or doc
    doc["harga"] = {**DEFAULT_PRICES, **doc.get("harga", {})}
    doc["aturan"] = {**DEFAULT_RULES, **doc.get("aturan", {})}
    return doc


async def create_session(role: str, nama: str, employee_id: str | None = None, outlet: str | None = None) -> str:
    token = secrets.token_urlsafe(32)
    await db.sessions.insert_one({"token": token, "role": role, "nama": nama, "employee_id": employee_id,
                                  "outlet": outlet, "created_at": datetime.now(timezone.utc)})
    return token


async def current_user(request: Request) -> dict:
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Silakan masuk dengan PIN")
    s = await db.sessions.find_one({"token": token})
    if not s or (s["role"] == "kasir" and not s.get("employee_id")):
        raise HTTPException(401, "Sesi berakhir, silakan masuk lagi")
    if s["role"] == "kasir":
        emp = await db.employees.find_one({"id": s["employee_id"], "aktif": True})
        if not emp:
            raise HTTPException(401, "Akun karyawan tidak aktif")
        s["nama"] = emp["nama"]  # follow renames by the owner
    return {"role": s["role"], "nama": s.get("nama", ""), "token": token,
            "employee_id": s.get("employee_id"), "outlet": s.get("outlet")}


async def require_owner(user: dict = Depends(current_user)) -> dict:
    if user["role"] != "pemilik":
        raise HTTPException(403, "Hanya pemilik yang bisa mengakses ini")
    return user


def cookie_secure() -> bool:
    return os.environ.get("COOKIE_SECURE", "true").lower() == "true"
