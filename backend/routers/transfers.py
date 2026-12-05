"""Stock moves between outlets: owner records them directly, cashiers request them for owner approval."""

import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import current_user, require_owner
from lib.calc import PRODUCT_LABEL
from lib.carry import carry_for, flag_import_chain
from lib.dates import today_iso
from lib.db import ALIVE, db
from lib.outlets import check_outlet
from lib.sync import trigger_sync
from models.common import OkResponse
from models.report import Carry, TolakInput, Transfer, TransferInput, TransferRequest, TransferRequestInput

router = APIRouter(prefix="/transfers")


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def clean(body: TransferInput) -> dict:
    """Validate a transfer body and return it as a normalized dict."""
    check_outlet(body.dari)
    check_outlet(body.ke)
    if body.dari == body.ke:
        raise HTTPException(400, "Outlet asal dan tujuan harus berbeda")
    produk = {k: float(v) for k, v in body.produk.items() if k in PRODUCT_LABEL and v}
    if any(v < 0 for v in produk.values()):
        raise HTTPException(400, "Jumlah tidak boleh negatif")
    if not (body.ayam or body.beras or produk):
        raise HTTPException(400, "Isi minimal satu jumlah yang dipindah")
    return {**body.model_dump(), "produk": produk, "catatan": body.catatan.strip()}


async def insert_transfer(data: dict, by: str) -> dict:
    doc = {**data, "id": str(uuid.uuid4()), "created_at": now(), "created_by": by}
    await db.transfers.insert_one(dict(doc))
    await flag_import_chain()
    trigger_sync()
    return doc


@router.get("", response_model=list[Transfer])
async def list_transfers(outlet: str | None = None, _: dict = Depends(require_owner)):
    q: dict = dict(ALIVE)
    if outlet and outlet != "all":
        q["$or"] = [{"dari": outlet}, {"ke": outlet}]
    return await db.transfers.find(q, {"_id": 0}).sort([("tanggal", -1), ("created_at", -1)]).to_list(1000)


@router.post("", response_model=Transfer)
async def create_transfer(body: TransferInput, user: dict = Depends(require_owner)):
    return await insert_transfer(clean(body), user["nama"])


# ---- Cashier requests (owner approves) ----

@router.get("/requests/sisa", response_model=Carry | None)
async def sisa_untuk_pindah(setelah_shift: str = "Pagi", user: dict = Depends(current_user)):
    """Leftovers of the cashier's outlet right after today's `setelah_shift` (incl. transfers already approved)."""
    if setelah_shift not in ("Pagi", "Malam"):
        raise HTTPException(422, "Shift harus Pagi atau Malam")
    today = today_iso("Asia/Jakarta")
    nxt = (today, "Malam") if setelah_shift == "Pagi" else ((date.fromisoformat(today) + timedelta(days=1)).isoformat(), "Pagi")
    return await carry_for(nxt[0], nxt[1], check_outlet(user.get("outlet") or "PDW"))


@router.get("/requests", response_model=list[TransferRequest])
async def list_requests(status: str | None = None, outlet: str | None = None, user: dict = Depends(current_user)):
    q: dict = {}
    if user["role"] == "kasir":
        q["diajukan_oleh_id"] = user["employee_id"]
    elif outlet and outlet != "all":
        q["$or"] = [{"dari": outlet}, {"ke": outlet}]
    if status:
        q["status"] = status
    return await db.transfer_requests.find(q, {"_id": 0}).sort("created_at", -1).to_list(100 if user["role"] == "kasir" else 500)


@router.post("/requests", response_model=TransferRequest)
async def create_request(body: TransferRequestInput, user: dict = Depends(current_user)):
    if user["role"] != "kasir":
        raise HTTPException(403, "Pemilik langsung mencatat pindah stok")
    data = clean(TransferInput(tanggal=today_iso("Asia/Jakarta"), dari=user.get("outlet") or "", **body.model_dump()))
    doc = {**data, "id": str(uuid.uuid4()), "status": "menunggu", "diajukan_oleh": user["nama"],
           "diajukan_oleh_id": user["employee_id"], "created_at": now(), "transfer_id": None, "alasan_tolak": "", "diputus_oleh": ""}
    await db.transfer_requests.insert_one(dict(doc))
    return doc


async def pending(id: str) -> dict:
    r = await db.transfer_requests.find_one({"id": id}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Pengajuan tidak ditemukan")
    if r["status"] != "menunggu":
        raise HTTPException(409, f"Pengajuan sudah {r['status']}")
    return r


@router.post("/requests/{id}/setujui", response_model=TransferRequest)
async def approve_request(id: str, user: dict = Depends(require_owner)):
    r = await pending(id)
    # Claim first so a double click cannot create two transfers.
    claimed = await db.transfer_requests.update_one({"id": id, "status": "menunggu"},
                                                    {"$set": {"status": "disetujui", "diputus_oleh": user["nama"]}})
    if not claimed.modified_count:
        raise HTTPException(409, "Pengajuan sudah diputuskan")
    fields = {k: r[k] for k in TransferInput.model_fields}
    note = f"Diajukan {r['diajukan_oleh']}" + (f": {r['catatan']}" if r["catatan"] else "")
    t = await insert_transfer({**fields, "catatan": note}, user["nama"])
    await db.transfer_requests.update_one({"id": id}, {"$set": {"transfer_id": t["id"], "diputus_at": now()}})
    return {**r, "status": "disetujui", "diputus_oleh": user["nama"], "transfer_id": t["id"]}


@router.post("/requests/{id}/tolak", response_model=TransferRequest)
async def reject_request(id: str, body: TolakInput, user: dict = Depends(require_owner)):
    r = await pending(id)
    upd = {"status": "ditolak", "alasan_tolak": body.alasan.strip(), "diputus_oleh": user["nama"], "diputus_at": now()}
    await db.transfer_requests.update_one({"id": id, "status": "menunggu"}, {"$set": upd})
    return {**r, **upd}


@router.delete("/{id}", response_model=OkResponse)
async def delete_transfer(id: str, _: dict = Depends(require_owner)):
    # Soft delete, like reports.
    res = await db.transfers.update_one({"id": id, **ALIVE}, {"$set": {"deleted": True, "deleted_at": now()}})
    if not res.matched_count:
        raise HTTPException(404, "Data pindah stok tidak ditemukan")
    await flag_import_chain()
    trigger_sync()
    return OkResponse(message="Pindah stok dihapus")
