"""One-off: import legacy 'HC PDW' blocks into Mongo (idempotent by sheet_row). Read-only on the sheet."""

import asyncio

from lib.db import ensure_indexes
from routers.admin import import_legacy


async def main():
    await ensure_indexes()
    print(await import_legacy())


if __name__ == "__main__":
    asyncio.run(main())
