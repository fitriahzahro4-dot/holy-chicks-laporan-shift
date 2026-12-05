"""Owner check & balance: tick each expense item against the scanned receipt."""

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import require_owner
from lib.dates import today_iso
from lib.db import ALIVE, db
from lib.outlets import outlet_filter
from models.report import CekItemInput, CekStrukList, CekStrukReport

router = APIRouter(prefix="/cek-struk")


async def shape(r: dict) -> dict:
    items = r.get("pengeluaran") or []
    ids = sorted({e["struk_id"] for e in items if e.get("struk_id")})
    struk = await db.receipts.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "toko": 1, "total": 1}).to_list(50) if ids else []
    return {"id": r["id"], "outlet": r.get("outlet") or "PDW", "tanggal": r.get("tanggal"), "shift": r["shift"],
            "kasir": r.get("kasir", ""), "source": r.get("source", "app"), "pengeluaran": items,
            "total": sum(float(e.get("jumlah") or 0) for e in items), "dicek": sum(1 for e in items if e.get("dicek")),
            "struk": struk}


@router.get("", response_model=CekStrukList)
async def list_cek(outlet: str | None = None, dari: str | None = None, sampai: str | None = None,
                   status: str = "semua", sumber: str = "semua", _: dict = Depends(require_owner)):
    today = today_iso("Asia/Jakarta")
    q: dict = {**ALIVE, **outlet_filter(outlet), "pengeluaran.0": {"$exists": True},
               "tanggal": {"$gte": dari or (date.fromisoformat(today) - timedelta(days=13)).isoformat(), "$lte": sampai or today}}
    if sumber == "struk":
        q["pengeluaran.struk_id"] = {"$nin": [None, ""]}
    if status == "belum":
        q["pengeluaran"] = {"$elemMatch": {"dicek": {"$ne": True}}}
    docs = await db.reports.find(q, {"_id": 0}).sort([("tanggal", -1), ("shift", -1)]).to_list(300)
    reports = [await shape(r) for r in docs]
    return CekStrukList(reports=reports, item_total=sum(len(r["pengeluaran"]) for r in reports),
                        item_dicek=sum(r["dicek"] for r in reports))


@router.post("/{id}", response_model=CekStrukReport)
async def tick(id: str, body: list[CekItemInput], user: dict = Depends(require_owner)):
    """Set dicek on one or more items (index into pengeluaran)."""
    r = await db.reports.find_one({"id": id, **ALIVE}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Laporan tidak ditemukan")
    n = len(r.get("pengeluaran") or [])
    now = datetime.now(timezone.utc).isoformat()
    upd: dict = {}
    for it in body:
        if it.index >= n:
            raise HTTPException(400, f"Item ke-{it.index + 1} tidak ada")
        p = f"pengeluaran.{it.index}"
        upd |= {f"{p}.dicek": it.dicek, f"{p}.dicek_oleh": user["nama"] if it.dicek else "", f"{p}.dicek_at": now if it.dicek else None}
    if upd:
        await db.reports.update_one({"id": id}, {"$set": upd})
    return await shape(await db.reports.find_one({"id": id}, {"_id": 0}))
