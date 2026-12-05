"""Scan a shopping receipt -> expense lines the kasir can still edit before saving the report."""

import base64
import logging
from datetime import datetime, timezone
import uuid

from fastapi import APIRouter, Depends, HTTPException

from lib.ai_struk import read_receipt
from lib.auth import current_user
from lib.db import db
from lib.dates import today_iso
from lib.outlets import check_outlet
from models.quality import Struk, StrukUpload
from routers.quality import decode

router = APIRouter(prefix="/struk")
logger = logging.getLogger(__name__)


@router.post("", response_model=Struk)
async def scan(body: StrukUpload, user: dict = Depends(current_user)):
    outlet = check_outlet(user["outlet"] if user["role"] == "kasir" else (body.outlet or "PDW"))
    mime, raw = decode(body.photo)
    b64 = base64.b64encode(raw).decode()
    try:
        res = await read_receipt(b64)
    except Exception as exc:
        logger.exception("Receipt read failed")
        raise HTTPException(502, f"AI gagal membaca struk, coba foto lebih jelas ({str(exc)[:80]})")
    if not res["items"]:
        raise HTTPException(422, "Tidak ada barang yang terbaca. Foto struk lebih dekat dan terang, atau isi manual.")
    now = datetime.now(timezone.utc).isoformat()
    pid = str(uuid.uuid4())
    await db.photos.insert_one({"id": pid, "mime": mime, "data": b64, "outlet": outlet, "tanggal": today_iso("Asia/Jakarta"),
                                "kind": "struk", "uploaded_by": user["nama"], "created_at": now})
    doc = {"id": pid, **res, "outlet": outlet, "uploaded_by": user["nama"], "created_at": now}
    await db.receipts.insert_one(dict(doc))
    return doc
