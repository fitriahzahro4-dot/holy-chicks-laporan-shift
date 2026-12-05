"""One-off (idempotent): reports without an outlet belong to HC PDW; seed the 6 employees."""
import asyncio

from lib.db import db, ensure_indexes
from lib.outlets import ensure_employees


async def main():
    await ensure_indexes()
    r = await db.reports.update_many({"outlet": {"$exists": False}}, {"$set": {"outlet": "PDW"}})
    await ensure_employees()
    print("reports set to PDW:", r.modified_count, "employees:", await db.employees.count_documents({}))


if __name__ == "__main__":
    asyncio.run(main())
