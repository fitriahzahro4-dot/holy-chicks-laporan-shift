"""Shift photos (fried food + cleanliness) rated by AI with 1-5 stars."""

import base64
import binascii
import logging
import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Response

from lib.ai_quality import rate_photos
from lib.auth import current_user, require_owner
from lib.dates import today_iso
from lib.db import ALIVE, db
from lib.outlets import check_outlet
from lib.sync import trigger_sync
from models.quality import Peringkat, PeringkatRow, Quality, QualityUpload

router = APIRouter(prefix="/quality")
logger = logging.getLogger(__name__)
MAX_BYTES = 2_500_000


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def decode(p: str) -> tuple[str, bytes]:
    b64 = p.split(",", 1)[1] if p.startswith("data:") else p
    try:
        raw = base64.b64decode(b64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(400, "Foto tidak bisa dibaca")
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "Foto terlalu besar (maks. 2,5 MB)")
    if raw[:3] == b"\xff\xd8\xff":
        mime = "image/jpeg"
    elif raw[:8] == b"\x89PNG\r\n\x1a\n":
        mime = "image/png"
    elif raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        mime = "image/webp"
    else:
        raise HTTPException(400, "Format foto harus JPG, PNG, atau WEBP")
    return mime, raw


async def run_rating(doc: dict) -> dict:
    photos = await db.photos.find({"id": {"$in": doc["photo_ids"]}}, {"_id": 0, "data": 1}).to_list(10)
    try:
        res = await rate_photos([p["data"] for p in photos])
        upd = {**res, "status": "ok", "error": "", "rated_at": now()}
    except Exception as exc:  # shown to the user; they can retry
        logger.exception("AI rating failed")
        upd = {"status": "gagal", "error": f"Penilaian AI gagal: {str(exc)[:160]}"}
    await db.quality.update_one({"id": doc["id"]}, {"$set": upd})
    trigger_sync()  # stars go to the Laporan Rapi / Rekap Bulanan tabs
    return {**doc, **upd}


@router.post("", response_model=Quality)
async def upload(body: QualityUpload, user: dict = Depends(current_user)):
    if user["role"] == "kasir":
        outlet, tanggal = user["outlet"], today_iso("Asia/Jakarta")
    else:
        outlet, tanggal = body.outlet, body.tanggal or today_iso("Asia/Jakarta")
    outlet = check_outlet(outlet)
    decoded = [decode(p) for p in body.photos]
    ids = []
    for mime, raw in decoded:
        pid = str(uuid.uuid4())
        await db.photos.insert_one({"id": pid, "mime": mime, "data": base64.b64encode(raw).decode(), "outlet": outlet,
                                    "tanggal": tanggal, "uploaded_by": user["nama"], "created_at": now()})
        ids.append(pid)
    # One rating per outlet shift: a new upload replaces the previous one (soft delete).
    await db.quality.update_many({"outlet": outlet, "tanggal": tanggal, "shift": body.shift, **ALIVE},
                                 {"$set": {"deleted": True, "deleted_at": now()}})
    doc = {"id": str(uuid.uuid4()), "outlet": outlet, "tanggal": tanggal, "shift": body.shift, "kasir": user["nama"],
           "kasir_id": user.get("employee_id"), "photo_ids": ids, "status": "menilai", "keseluruhan": None,
           "gorengan": {"bintang": None, "catatan": ""}, "kebersihan": {"bintang": None, "catatan": ""},
           "catatan": "", "error": "", "created_at": now()}
    await db.quality.insert_one(dict(doc))
    return await run_rating(doc)


@router.post("/{id}/nilai-ulang", response_model=Quality)
async def rerate(id: str, user: dict = Depends(current_user)):
    doc = await db.quality.find_one({"id": id, **ALIVE}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Penilaian tidak ditemukan")
    if user["role"] == "kasir" and doc["outlet"] != user["outlet"]:
        raise HTTPException(403, "Bukan outlet Anda")
    return await run_rating(doc)


@router.get("/mine", response_model=list[Quality])
async def mine(user: dict = Depends(current_user)):
    q: dict = {"tanggal": today_iso("Asia/Jakarta"), **ALIVE}
    if user["role"] == "kasir":
        q["outlet"] = user["outlet"]
    return await db.quality.find(q, {"_id": 0}).sort("created_at", -1).to_list(20)


@router.get("", response_model=list[Quality])
async def list_quality(outlet: str | None = None, dari: str | None = None, sampai: str | None = None,
                       _: dict = Depends(require_owner)):
    today = today_iso("Asia/Jakarta")
    q: dict = {**ALIVE, "tanggal": {"$gte": dari or (date.fromisoformat(today) - timedelta(days=30)).isoformat(),
                                    "$lte": sampai or today}}
    if outlet and outlet != "all":
        q["outlet"] = outlet
    return await db.quality.find(q, {"_id": 0}).sort([("tanggal", -1), ("shift", -1)]).to_list(500)


@router.get("/peringkat", response_model=Peringkat)
async def peringkat(bulan: str | None = None, outlet: str | None = None, _: dict = Depends(require_owner)):
    """Monthly employee ranking by average AI stars (gorengan + kebersihan)."""
    bulan = bulan or today_iso("Asia/Jakarta")[:7]
    if len(bulan) != 7 or bulan[4] != "-":
        raise HTTPException(422, "Format bulan harus YYYY-MM")
    q: dict = {"status": "ok", "tanggal": {"$regex": f"^{bulan}-"}, **ALIVE}
    if outlet and outlet != "all":
        q["outlet"] = outlet
    names = {e["id"]: e["nama"] async for e in db.employees.find({}, {"_id": 0, "id": 1, "nama": 1})}
    g: dict[str, dict] = {}
    for r in await db.quality.find(q, {"_id": 0}).to_list(100000):
        key = r.get("kasir_id") or f"nama:{r['kasir']}"
        x = g.setdefault(key, {"kasir": names.get(r.get("kasir_id") or "", r["kasir"]), "shifts": 0, "g": [], "k": [], "outlets": set()})
        x["shifts"] += 1
        x["outlets"].add(r["outlet"])
        if r["gorengan"].get("bintang"):
            x["g"].append(r["gorengan"]["bintang"])
        if r["kebersihan"].get("bintang"):
            x["k"].append(r["kebersihan"]["bintang"])
    avg = lambda xs: round(sum(xs) / len(xs), 2) if xs else None  # noqa: E731
    rows = []
    for x in g.values():
        ga, ka = avg(x["g"]), avg(x["k"])
        parts = [v for v in (ga, ka) if v is not None]
        rows.append({"kasir": x["kasir"], "shifts": x["shifts"], "outlets": sorted(x["outlets"]), "gorengan": ga, "kebersihan": ka,
                     "skor": round(sum(parts) / len(parts), 2) if parts else None})
    rows.sort(key=lambda r: (-(r["skor"] or 0), -r["shifts"], r["kasir"]))
    return Peringkat(bulan=bulan, rows=[PeringkatRow(rank=i + 1, **r) for i, r in enumerate(rows)])


@router.get("/photo/{id}")
async def photo(id: str, user: dict = Depends(current_user)):
    p = await db.photos.find_one({"id": id}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Foto tidak ditemukan")
    if user["role"] == "kasir" and p["outlet"] != user["outlet"]:
        raise HTTPException(403, "Bukan outlet Anda")
    return Response(base64.b64decode(p["data"]), media_type=p["mime"], headers={"Cache-Control": "private, max-age=86400"})
