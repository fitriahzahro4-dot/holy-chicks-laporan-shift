"""Outlet closures: a (outlet, tanggal, shift) slot where the outlet does not open, so no report is expected."""

import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import current_user
from lib.dates import today_iso
from lib.db import ALIVE, db
from lib.outlets import check_outlet
from models.common import OkResponse
from models.report import Closure, ClosureInput

router = APIRouter(prefix="/closures")


@router.get("", response_model=list[Closure])
async def list_closures(outlet: str | None = None, dari: str | None = None, user: dict = Depends(current_user)):
    today = today_iso("Asia/Jakarta")
    if user["role"] == "kasir":
        outlet, dari = user["outlet"], today
    q: dict = {**ALIVE, "tanggal": {"$gte": dari or (date.fromisoformat(today) - timedelta(days=30)).isoformat()}}
    if outlet and outlet != "all":
        q["outlet"] = outlet
    return await db.closures.find(q, {"_id": 0}).sort([("tanggal", -1), ("shift", -1)]).to_list(500)


@router.post("", response_model=Closure)
async def create_closure(body: ClosureInput, user: dict = Depends(current_user)):
    data = body.model_dump()
    if user["role"] == "kasir":
        data["outlet"], data["tanggal"] = user["outlet"], today_iso("Asia/Jakarta")
    outlet = check_outlet(data["outlet"])
    if not data["tanggal"]:
        raise HTTPException(400, "Tanggal wajib diisi")
    if await db.reports.find_one({"outlet": outlet, "tanggal": data["tanggal"], "shift": data["shift"], **ALIVE}):
        raise HTTPException(409, f"Sudah ada laporan {outlet} shift {data['shift']} {data['tanggal']}")
    doc = {**data, "alasan": data["alasan"].strip(), "id": str(uuid.uuid4()), "created_by": user["nama"],
           "created_role": user["role"], "created_at": datetime.now(timezone.utc).isoformat()}
    if await db.closures.find_one({"outlet": outlet, "tanggal": data["tanggal"], "shift": data["shift"], **ALIVE}):
        raise HTTPException(409, f"{outlet} sudah ditandai tutup shift {data['shift']} {data['tanggal']}")
    await db.closures.insert_one(dict(doc))
    return doc


@router.delete("/{id}", response_model=OkResponse)
async def delete_closure(id: str, user: dict = Depends(current_user)):
    c = await db.closures.find_one({"id": id, **ALIVE})
    if not c:
        raise HTTPException(404, "Tanda tutup tidak ditemukan")
    if user["role"] == "kasir" and (c["outlet"] != user["outlet"] or c["tanggal"] != today_iso("Asia/Jakarta")):
        raise HTTPException(403, "Hanya pemilik yang bisa membatalkan tanda tutup ini")
    # Soft delete, like reports and transfers.
    await db.closures.update_one({"id": id}, {"$set": {"deleted": True, "deleted_at": datetime.now(timezone.utc).isoformat(),
                                                       "deleted_by": user["nama"]}})
    return OkResponse(message="Outlet dibuka lagi")
