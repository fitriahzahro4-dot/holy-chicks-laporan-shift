"""Write tidy tabs 'Laporan Rapi' + 'Rekap Bulanan' into the same spreadsheet (legacy tabs untouched)."""

import asyncio
import logging
from collections import defaultdict
from datetime import datetime, timezone

from lib.calc import PRODUCT_LABEL
from lib.connector import list_tabs, rng, sheet_id, sheets_call
from lib.db import ALIVE, db
from lib.outlets import OUTLET_NAMA

logger = logging.getLogger(__name__)
TAB_REPORTS = "Laporan Rapi"
TAB_MONTHLY = "Rekap Bulanan"
MONTHS = ["", "Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus",
          "September", "Oktober", "November", "Desember"]

REPORT_HEADER = [
    "Outlet", "Tanggal", "Shift", "Kasir", "Stok Ayam", "Sisa Ayam", "Ayam Terjual", "Stok Beras", "Sisa Beras",
    "Porsi Nasi", "Terjual Paket A", "Terjual Paket B", "Terjual Paket C", "Terjual Sambal", "Terjual Nasi",
    "Omset Bersih", "QRIS", "Jam QRIS", "Nilai Sisa Sekarang", "Total Pengeluaran", "Rincian Pengeluaran",
    "Jumlah Disetor", "Setor + QRIS", "Omset Kotor", "Bagian 70%",
    "Bintang Gorengan", "Bintang Kebersihan", "Bintang Keseluruhan", "Catatan AI", "Status", "Catatan", "Sumber", "ID",
]
REPORT_MONEY_COLS = [15, 16, 18, 19, 21, 22, 23, 24]
MONTHLY_HEADER = [
    "Bulan", "Outlet", "Jumlah Shift", "Omset Bersih", "QRIS", "Pengeluaran", "Jumlah Disetor", "Rata-rata Omset Bersih / Shift",
    "Omset Bersih Pagi", "Omset Bersih Malam", "Shift Setor Minus", "Perlu Dicek",
    "Shift Dinilai AI", "Rata-rata Bintang Gorengan", "Rata-rata Bintang Kebersihan", "Rata-rata Bintang Keseluruhan",
]
MONTHLY_MONEY_COLS = [3, 4, 5, 6, 7, 8, 9]

_lock = asyncio.Lock()
_pending = False


def _txt(s: str) -> str:
    s = str(s or "")
    return "'" + s if s[:1] in ("=", "+", "-", "@") else s


def _sort_key(r: dict):
    return (r.get("tanggal") or "9999", r.get("outlet") or "", 0 if r.get("shift") == "Pagi" else 1, r.get("sheet_row") or 0)


def _qkey(x: dict) -> tuple:
    return (x.get("outlet") or "PDW", x.get("tanggal"), x.get("shift"))


def report_row(r: dict, q: dict | None = None) -> list:
    q = q or {}
    s = r["ringkasan"]
    t = s["terjual"]
    flagged = bool(r.get("flags")) and not r.get("resolved")
    return [
        OUTLET_NAMA.get(r.get("outlet") or "PDW", r.get("outlet")), r.get("tanggal") or _txt(r.get("tanggal_asli") or ""), r["shift"], _txt(r["kasir"]),
        s["total_stok_ayam"], r["sisa_ayam"], s["ayam_terjual"], r["stok_beras"], r["sisa_beras"],
        s["nasi_porsi"], t["paket_a"], t["paket_b"], t["paket_c"], t["sambal"], t["nasi"],
        s["penjualan_bersih"], s["qris"], r.get("qris_jam") or "", s["sisa_sekarang_nilai"], s["total_pengeluaran"],
        _txt(", ".join(f"{e['nama']} {round(e['jumlah']):,}".replace(",", ".") for e in r.get("pengeluaran", []))),
        s["jumlah_disetor"], s["setor_plus_qris"], s["omset"], s["bagian"],
        (q.get("gorengan") or {}).get("bintang") or "", (q.get("kebersihan") or {}).get("bintang") or "",
        q.get("keseluruhan") or "", _txt(q.get("catatan") or ""),
        "Perlu dicek" if flagged else "OK", _txt("; ".join(r.get("flags") or []) if flagged else r.get("catatan", "")),
        "Impor sheet lama" if r.get("source") == "import" else "Aplikasi", r["id"],
    ]


def _avg(xs: list) -> float | str:
    return round(sum(xs) / len(xs), 2) if xs else ""


def monthly_rows(reports: list[dict], ratings: list[dict] | None = None) -> list[list]:
    g: dict[tuple, dict] = defaultdict(lambda: defaultdict(float))
    stars: dict[tuple, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    for q in ratings or []:
        for key in ((q["tanggal"][:7], q["outlet"]), (q["tanggal"][:7], "~")):
            g[key]  # month shows up even if only photos exist
            stars[key]["n"].append(1)
            for a in ("gorengan", "kebersihan"):
                if (q.get(a) or {}).get("bintang"):
                    stars[key][a].append(q[a]["bintang"])
            if q.get("keseluruhan"):
                stars[key]["all"].append(q["keseluruhan"])
    for r in reports:
        if not r.get("tanggal"):
            continue
        s = r["ringkasan"]
        for x in (g[(r["tanggal"][:7], r.get("outlet") or "PDW")], g[(r["tanggal"][:7], "~")]):
            _add(x, r, s)
    out = []
    for m, o in sorted(g):
        x = g[(m, o)]
        st = stars[(m, o)]
        y, mo = m.split("-")
        out.append([f"'{MONTHS[int(mo)]} {y}", "Semua outlet" if o == "~" else OUTLET_NAMA.get(o, o), x["n"], x["omset"], x["qris"],
                    x["peng"], x["setor"], round(x["omset"] / x["n"]) if x["n"] else 0, x["pagi"], x["malam"], x["minus"], x["cek"],
                    len(st["n"]), _avg(st["gorengan"]), _avg(st["kebersihan"]), _avg(st["all"])])
    return out


def _add(x: dict, r: dict, s: dict) -> None:
    x["n"] += 1
    x["omset"] += s["penjualan_bersih"]  # omset bersih = omset - nilai sisa shift sekarang
    x["qris"] += s["qris"]
    x["peng"] += s["total_pengeluaran"]
    x["setor"] += s["jumlah_disetor"]
    x["pagi" if r["shift"] == "Pagi" else "malam"] += s["penjualan_bersih"]
    x["minus"] += 1 if s["jumlah_disetor"] < 0 else 0
    x["cek"] += 1 if r.get("flags") and not r.get("resolved") else 0


async def _ensure_tabs() -> dict[str, int]:
    tabs = {t["title"]: t["sheetId"] for t in await list_tabs()}
    reqs = [
        {"addSheet": {"properties": {"title": name, "gridProperties": {"frozenRowCount": 1}}}}
        for name in (TAB_REPORTS, TAB_MONTHLY) if name not in tabs
    ]
    if reqs:
        await sheets_call("POST", ":batchUpdate", json={"requests": reqs})
        tabs = {t["title"]: t["sheetId"] for t in await list_tabs()}
    return tabs


def _format_requests(sid: int, ncols: int, money_cols: list[int], nrows: int, date_cols: tuple[int, ...] = ()) -> list[dict]:
    reqs: list[dict] = [
        {"repeatCell": {
            "range": {"sheetId": sid, "startRowIndex": 0, "endRowIndex": 1, "startColumnIndex": 0, "endColumnIndex": ncols},
            "cell": {"userEnteredFormat": {"textFormat": {"bold": True, "foregroundColor": {"red": 1, "green": 1, "blue": 1}},
                                           "backgroundColor": {"red": 0.85, "green": 0.47, "blue": 0.02}}},
            "fields": "userEnteredFormat(textFormat,backgroundColor)"}},
        {"updateSheetProperties": {"properties": {"sheetId": sid, "gridProperties": {"frozenRowCount": 1}},
                                   "fields": "gridProperties.frozenRowCount"}},
    ]
    # Reset formats first so a column that moved (e.g. after adding "Outlet") doesn't keep an old Rupiah format.
    reqs.append({"repeatCell": {
        "range": {"sheetId": sid, "startRowIndex": 1, "startColumnIndex": 0, "endColumnIndex": ncols},
        "cell": {"userEnteredFormat": {}}, "fields": "userEnteredFormat.numberFormat"}})
    for c in date_cols:
        reqs.append({"repeatCell": {
            "range": {"sheetId": sid, "startRowIndex": 1, "endRowIndex": max(nrows + 1, 2), "startColumnIndex": c, "endColumnIndex": c + 1},
            "cell": {"userEnteredFormat": {"numberFormat": {"type": "DATE", "pattern": "dd/mm/yyyy"}}},
            "fields": "userEnteredFormat.numberFormat"}})
    for c in money_cols:
        reqs.append({"repeatCell": {
            "range": {"sheetId": sid, "startRowIndex": 1, "endRowIndex": max(nrows + 1, 2), "startColumnIndex": c, "endColumnIndex": c + 1},
            "cell": {"userEnteredFormat": {"numberFormat": {"type": "NUMBER", "pattern": '"Rp"#,##0;[Red]-"Rp"#,##0'}}},
            "fields": "userEnteredFormat.numberFormat"}})
    reqs.append({"autoResizeDimensions": {"dimensions": {"sheetId": sid, "dimension": "COLUMNS", "startIndex": 0, "endIndex": ncols}}})
    return reqs


async def _write_tab(name: str, header: list, rows: list[list]) -> None:
    await sheets_call("POST", f"/values/{rng(name)}:clear", json={})
    await sheets_call("PUT", f"/values/{rng(name, 'A1')}", params={"valueInputOption": "USER_ENTERED"},
                      json={"values": [header, *rows]})


async def sync_all() -> int:
    reports = await db.reports.find(ALIVE, {"_id": 0}).to_list(100000)
    reports.sort(key=_sort_key)
    tabs = await _ensure_tabs()
    ratings = await db.quality.find({"status": "ok", **ALIVE}, {"_id": 0, "outlet": 1, "tanggal": 1, "shift": 1, "gorengan": 1,
                                                               "kebersihan": 1, "keseluruhan": 1, "catatan": 1}).to_list(100000)
    by_slot = {_qkey(q): q for q in ratings}
    rows = [report_row(r, by_slot.get(_qkey(r))) for r in reports]
    monthly = monthly_rows(reports, ratings)
    await _write_tab(TAB_REPORTS, REPORT_HEADER, rows)
    await _write_tab(TAB_MONTHLY, MONTHLY_HEADER, monthly)
    reqs = _format_requests(tabs[TAB_REPORTS], len(REPORT_HEADER), REPORT_MONEY_COLS, len(rows), date_cols=(1,))
    reqs += _format_requests(tabs[TAB_MONTHLY], len(MONTHLY_HEADER), MONTHLY_MONEY_COLS, len(monthly))
    await sheets_call("POST", ":batchUpdate", json={"requests": reqs})
    return len(rows)


async def _set_status(**fields) -> None:
    await db.sync_status.update_one({"_id": "main"}, {"$set": fields}, upsert=True)


async def run_sync() -> None:
    """Serialised sync; a request arriving mid-sync schedules exactly one more run."""
    global _pending
    if _lock.locked():
        _pending = True
        return
    async with _lock:
        while True:
            _pending = False
            await _set_status(state="running", message="Sedang menyinkronkan…")
            try:
                n = await sync_all()
                await _set_status(state="ok", rows=n, message=f"{n} laporan tersinkron",
                                  last_sync_at=datetime.now(timezone.utc).isoformat())
            except Exception as exc:  # surfaced in the UI status card
                logger.exception("sheet sync failed")
                await _set_status(state="error", message=str(exc)[:300])
            if not _pending:
                break


def trigger_sync() -> None:
    asyncio.create_task(run_sync())


def spreadsheet_url() -> str:
    return f"https://docs.google.com/spreadsheets/d/{sheet_id()}/edit"


__all__ = ["run_sync", "trigger_sync", "spreadsheet_url", "TAB_REPORTS", "TAB_MONTHLY", "PRODUCT_LABEL"]
