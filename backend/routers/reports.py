import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query

from lib.auth import current_user, get_settings_doc, require_owner
from lib.calc import compute
from lib.dates import today_iso
from lib.db import ALIVE, db
from lib.sync import trigger_sync
from models.common import OkResponse
from lib.carry import carry_for, load_closed, slots_between
from lib.outlets import check_outlet, outlet_filter
from models.report import (
    CarryResponse, CorrectionDecision, PreviewRequest, Report, ReportInput, ResolveRequest, Summary,
)

router = APIRouter(prefix="/reports")


def _clean(body: ReportInput) -> dict:
    data = body.model_dump()
    data["kasir"] = data["kasir"].strip()
    data["pengeluaran"] = [e for e in data["pengeluaran"] if e["nama"].strip() or e["jumlah"]]
    for e in data["pengeluaran"]:
        e["nama"] = e["nama"].strip() or "Lain-lain"
    data["stok_ayam"] = [x for x in data["stok_ayam"] if x]
    data.pop("koreksi_usulan", None)
    return data


async def _get(id: str) -> dict:
    doc = await db.reports.find_one({"id": id, **ALIVE}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Laporan tidak ditemukan")
    return doc


@router.post("/preview", response_model=Summary)
async def preview(body: PreviewRequest, _: dict = Depends(current_user)):
    s = await get_settings_doc()
    return compute(body.model_dump(), s["harga"], s["aturan"])


@router.post("", response_model=Report)
async def create_report(body: ReportInput, user: dict = Depends(current_user)):
    s = await get_settings_doc()
    data = _clean(body)
    if user["role"] == "kasir":
        for e in data["pengeluaran"]:  # only the owner can tick items as checked
            e.update(dicek=False, dicek_oleh="", dicek_at=None)
        data["tanggal"] = data["tanggal"] or today_iso("Asia/Jakarta")
        data["outlet"] = user["outlet"]  # employees always report for the outlet they logged into
        data["kasir"] = user["nama"]
    data["outlet"] = check_outlet(data["outlet"])
    if not data["tanggal"]:
        raise HTTPException(400, "Tanggal wajib diisi")
    if await db.closures.find_one({"outlet": data["outlet"], "tanggal": data["tanggal"], "shift": data["shift"], **ALIVE}):
        raise HTTPException(409, f"{data['outlet']} ditandai tutup shift {data['shift']} {data['tanggal']}. Batalkan tanda tutup dulu.")
    now = datetime.now(timezone.utc).isoformat()
    flags = []
    if await db.reports.find_one({"tanggal": data["tanggal"], "shift": data["shift"], "outlet": data["outlet"], **ALIVE}):
        flags.append(f"Sudah ada laporan lain untuk {data['outlet']} {data['tanggal']} shift {data['shift']}")
    carry = await carry_for(data["tanggal"], data["shift"], data["outlet"])
    koreksi = None
    if user["role"] == "kasir":
        if carry:
            # Locked carry-over: the kasir cannot change what the previous shift handed over.
            extras = [x for x in body.stok_ayam[1:] if x]
            data["stok_ayam"] = [carry["sisa_ayam"], *extras]
            data["stok_beras"] = max(data["stok_beras"], carry["sisa_beras"])
            data["sisa_sebelumnya"] = dict(carry["sisa_sekarang"])
            data["sisa_dari"] = carry["kasir"]
            if body.koreksi_usulan:
                koreksi = {**body.koreksi_usulan.model_dump(), "status": "menunggu", "diajukan_oleh": user["nama"],
                           "diajukan_at": now, "diputuskan_at": None}
        else:
            flags.append("Tidak ada laporan shift sebelumnya — stok awal & sisa diisi manual oleh kasir")
    doc = {
        **data, "id": str(uuid.uuid4()), "tanggal_asli": data["tanggal"], "harga": s["harga"],
        "aturan": s["aturan"], "source": "app", "sheet_row": None, "flags": flags, "resolved": False,
        "carry": carry, "koreksi": koreksi,
        "created_at": now, "updated_at": now, "created_by": user["nama"], "created_by_id": user.get("employee_id"),
        "ringkasan": compute(data, s["harga"], s["aturan"]),
    }
    await db.reports.insert_one(dict(doc))
    trigger_sync()
    return doc


@router.get("/carryover", response_model=CarryResponse)
async def carryover(tanggal: str | None = None, shift: str = "Pagi", outlet: str | None = None,
                    user: dict = Depends(current_user)):
    if user["role"] == "kasir" or not tanggal:
        tanggal = today_iso("Asia/Jakarta")
    if user["role"] == "kasir":
        outlet = user["outlet"]
    if shift not in ("Pagi", "Malam"):
        raise HTTPException(422, "Shift harus Pagi atau Malam")
    carry = await carry_for(tanggal, shift, check_outlet(outlet))
    if not carry:
        return CarryResponse(carry=None, expected=False)
    # "expected" = every shift between the found report and this one was marked closed (or there is none).
    closed = await load_closed(outlet)
    gap = slots_between(carry["tanggal"], carry["shift"], tanggal, shift) if carry["tanggal"] else [("?", "?")]
    return CarryResponse(carry=carry, expected=all((outlet, *g) in closed for g in gap))


@router.get("/mine", response_model=list[Report])
async def my_reports(user: dict = Depends(current_user)):
    today = today_iso("Asia/Jakarta")
    q: dict = {"tanggal": today, **ALIVE}
    if user["role"] == "kasir":
        q["created_by_id"] = user["employee_id"]
    return await db.reports.find(q, {"_id": 0}).sort("created_at", -1).to_list(50)


@router.get("", response_model=list[Report])
async def list_reports(
    dari: str | None = None, sampai: str | None = None, kasir: str | None = None,
    shift: str | None = None, cek: bool = False, koreksi: str | None = None, outlet: str | None = None, limit: int = Query(500, le=2000),
    _: dict = Depends(require_owner),
):
    q: dict = {**ALIVE, **outlet_filter(outlet)}
    if dari or sampai:
        q["tanggal"] = {k: v for k, v in (("$gte", dari), ("$lte", sampai)) if v}
    if kasir:
        q["kasir"] = {"$regex": kasir.strip(), "$options": "i"}
    if shift:
        q["shift"] = shift
    if koreksi:
        q["koreksi.status"] = koreksi
    if cek:
        q["flags.0"] = {"$exists": True}
        q["resolved"] = {"$ne": True}
    return await db.reports.find(q, {"_id": 0}).sort([("tanggal", -1), ("shift", -1)]).to_list(limit)


@router.get("/{id}", response_model=Report)
async def get_report(id: str, user: dict = Depends(current_user)):
    doc = await _get(id)
    if user["role"] == "kasir" and doc.get("created_by_id") != user["employee_id"]:
        raise HTTPException(403, "Hanya pemilik yang bisa melihat laporan ini")
    return doc


@router.put("/{id}", response_model=Report)
async def update_report(id: str, body: ReportInput, _: dict = Depends(require_owner)):
    old = await _get(id)
    data = _clean(body)
    data["outlet"] = check_outlet(data["outlet"])
    if not data["tanggal"]:
        raise HTTPException(400, "Tanggal wajib diisi")
    s = await get_settings_doc()
    harga = old.get("harga") or s["harga"]
    aturan = old.get("aturan") or s["aturan"]
    upd = {**data, "updated_at": datetime.now(timezone.utc).isoformat(),
           "ringkasan": compute(data, harga, aturan)}
    await db.reports.update_one({"id": id}, {"$set": upd})
    trigger_sync()
    return await _get(id)


@router.post("/{id}/resolve", response_model=Report)
async def resolve_report(id: str, body: ResolveRequest, _: dict = Depends(require_owner)):
    await _get(id)
    await db.reports.update_one({"id": id}, {"$set": {"resolved": body.resolved}})
    trigger_sync()
    return await _get(id)


@router.post("/{id}/koreksi", response_model=Report)
async def decide_correction(id: str, body: CorrectionDecision, _: dict = Depends(require_owner)):
    doc = await _get(id)
    k = doc.get("koreksi")
    if not k or k.get("status") != "menunggu":
        raise HTTPException(400, "Tidak ada permintaan koreksi yang menunggu")
    now = datetime.now(timezone.utc).isoformat()
    upd: dict = {"koreksi.status": "disetujui" if body.action == "setujui" else "ditolak", "koreksi.diputuskan_at": now}
    if body.action == "setujui":
        carry_beras = (doc.get("carry") or {}).get("sisa_beras", 0)
        stok = list(doc.get("stok_ayam") or [0])
        stok[0] = k["sisa_ayam"]
        new = {**doc, "stok_ayam": stok, "stok_beras": doc["stok_beras"] - carry_beras + k["sisa_beras"],
               "sisa_sebelumnya": k["sisa_sebelumnya"]}
        s = await get_settings_doc()
        upd.update(stok_ayam=new["stok_ayam"], stok_beras=new["stok_beras"], sisa_sebelumnya=new["sisa_sebelumnya"],
                   updated_at=now, ringkasan=compute(new, doc.get("harga") or s["harga"], doc.get("aturan") or s["aturan"]))
    await db.reports.update_one({"id": id}, {"$set": upd})
    trigger_sync()
    return await _get(id)


@router.delete("/{id}", response_model=OkResponse)
async def delete_report(id: str, _: dict = Depends(require_owner)):
    # Soft delete: the report is hidden everywhere but kept in the database.
    res = await db.reports.update_one({"id": id, **ALIVE}, {"$set": {"deleted": True, "deleted_at": datetime.now(timezone.utc).isoformat()}})
    if not res.matched_count:
        raise HTTPException(404, "Laporan tidak ditemukan")
    trigger_sync()
    return OkResponse(message="Laporan dihapus")
