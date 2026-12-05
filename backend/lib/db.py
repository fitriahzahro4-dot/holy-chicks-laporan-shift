"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "status_checks": [IndexModel([("timestamp", DESCENDING)], name="timestamp_desc")],
    "reports": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("tanggal", DESCENDING), ("shift", DESCENDING)], name="tanggal_shift"),
        IndexModel([("sheet_row", ASCENDING)], name="sheet_row"),
        IndexModel([("created_by", ASCENDING), ("tanggal", ASCENDING)], name="created_by_tanggal"),
        IndexModel([("outlet", ASCENDING), ("tanggal", DESCENDING)], name="outlet_tanggal"),
        IndexModel([("created_by_id", ASCENDING), ("tanggal", ASCENDING)], name="created_by_id_tanggal"),
    ],
    "transfers": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("tanggal", DESCENDING)], name="tanggal"),
    ],
    "transfer_requests": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="status_created"),
        IndexModel([("diajukan_oleh_id", ASCENDING), ("created_at", DESCENDING)], name="by_created"),
    ],
    "closures": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("outlet", ASCENDING), ("tanggal", ASCENDING), ("shift", ASCENDING)], name="slot"),
    ],
    "quality": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("outlet", ASCENDING), ("tanggal", DESCENDING), ("shift", ASCENDING)], name="slot"),
    ],
    "photos": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "drafts": [IndexModel([("who", ASCENDING), ("outlet", ASCENDING), ("tanggal", ASCENDING)], name="key", unique=True)],
    "employees": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("pin_hash", ASCENDING)], name="pin_hash"),
    ],
    "sessions": [IndexModel([("token", ASCENDING)], name="token", unique=True)],
}

# Soft-deleted reports are kept but hidden from every query.
ALIVE: dict = {"deleted": {"$ne": True}}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)
