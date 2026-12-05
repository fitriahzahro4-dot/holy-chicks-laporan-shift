"""Server-side draft of the kasir's report form, so closing the browser doesn't lose typed data."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends

from lib.auth import current_user
from lib.dates import today_iso
from lib.db import db
from models.common import OkResponse
from models.report import Draft, DraftInput

router = APIRouter(prefix="/drafts")


def key(user: dict) -> dict:
    # One draft per person + outlet + day (owner sessions have no employee id).
    return {"who": user.get("employee_id") or f"{user['role']}:{user['nama']}", "outlet": user.get("outlet") or "",
            "tanggal": today_iso("Asia/Jakarta")}


@router.get("/mine", response_model=Draft | None)
async def get_draft(user: dict = Depends(current_user)):
    return await db.drafts.find_one(key(user), {"_id": 0, "report": 1, "applied_beras": 1, "updated_at": 1})


@router.put("/mine", response_model=Draft)
async def save_draft(body: DraftInput, user: dict = Depends(current_user)):
    doc = {**body.model_dump(), "updated_at": datetime.now(timezone.utc).isoformat()}
    await db.drafts.update_one(key(user), {"$set": doc}, upsert=True)
    return doc


@router.delete("/mine", response_model=OkResponse)
async def discard_draft(user: dict = Depends(current_user)):
    # A draft is scratch data owned by its writer; removing it on submit/"mulai ulang" is the intended lifecycle.
    await db.drafts.delete_many(key(user))
    return OkResponse(message="Draf dihapus")
