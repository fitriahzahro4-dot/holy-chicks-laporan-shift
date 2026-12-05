"""Owner-only: dashboard, settings, legacy import, Google Sheet sync."""

import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import current_user, get_settings_doc, hash_pin, require_owner
from lib.calc import DEFAULT_PRICES, DEFAULT_RULES, PRICE_LABEL, PRODUCTS, compute
from lib.connector import ConnectorError, read_values
from lib.dates import today_iso
from lib.db import ALIVE, db
from lib.carry import chain, evaluate_pair, flag_import_chain, load_closed
from lib.legacy_import import LEGACY_TABS, parse_blocks
from lib.outlets import outlet_filter, pin_in_use
from lib.sync import MONTHS, TAB_MONTHLY, TAB_REPORTS, run_sync, spreadsheet_url
from models.report import EvalRow, EvalTotals, Evaluasi
from models.common import Employee, EmployeeCreate, EmployeeUpdate
from models.common import (
    Dashboard, ImportResult, MinusItem, OkResponse, PeriodTotals, PinUpdate, PriceItem,
    SeriesPoint, Settings, SettingsUpdate, ShiftCompare, SyncStatus,
)

router = APIRouter()


# ---------- settings
@router.get("/settings", response_model=Settings)
async def get_settings(_: dict = Depends(current_user)):
    s = await get_settings_doc()
    return Settings(
        harga=s["harga"], aturan=s["aturan"], labels=PRICE_LABEL,
        produk=[PriceItem(key=k, label=lab, harga=s["harga"][k]) for k, lab in PRODUCTS],
        today=today_iso("Asia/Jakarta"),
    )


@router.put("/settings", response_model=Settings)
async def update_settings(body: SettingsUpdate, user: dict = Depends(require_owner)):
    s = await get_settings_doc()
    harga = {k: float(body.harga.get(k, v)) for k, v in s["harga"].items() if k in DEFAULT_PRICES}
    if any(v < 0 for v in harga.values()):
        raise HTTPException(400, "Harga tidak boleh negatif")
    upd: dict = {"harga": harga}
    if body.aturan:
        upd["aturan"] = {k: float(body.aturan.get(k, v)) for k, v in s["aturan"].items() if k in DEFAULT_RULES}
    await db.settings.update_one({"_id": "main"}, {"$set": upd})
    return await get_settings(user)


@router.put("/settings/pin", response_model=OkResponse)
async def update_pin(body: PinUpdate, _: dict = Depends(require_owner)):
    if await db.employees.find_one({"pin_hash": hash_pin(body.pin)}):
        raise HTTPException(400, "PIN sudah dipakai karyawan, pilih PIN lain")
    await db.settings.update_one({"_id": "main"}, {"$set": {"pins.pemilik": hash_pin(body.pin)}})
    return OkResponse(message="PIN pemilik diperbarui")


# ---------- employees
@router.get("/employees", response_model=list[Employee])
async def list_employees(_: dict = Depends(require_owner)):
    return await db.employees.find({}, {"_id": 0, "pin_hash": 0}).sort("urutan", 1).to_list(100)


@router.post("/employees", response_model=Employee)
async def create_employee(body: EmployeeCreate, _: dict = Depends(require_owner)):
    if await pin_in_use(body.pin):
        raise HTTPException(400, "PIN sudah dipakai, pilih PIN lain")
    doc = {"id": str(uuid.uuid4()), "nama": body.nama.strip(), "pin_hash": hash_pin(body.pin), "aktif": True,
           "urutan": await db.employees.count_documents({})}
    await db.employees.insert_one(dict(doc))
    return Employee(id=doc["id"], nama=doc["nama"], aktif=True)


@router.put("/employees/{id}", response_model=Employee)
async def update_employee(id: str, body: EmployeeUpdate, _: dict = Depends(require_owner)):
    if not await db.employees.find_one({"id": id}):
        raise HTTPException(404, "Karyawan tidak ditemukan")
    upd: dict = {}
    if body.nama is not None:
        upd["nama"] = body.nama.strip()
    if body.aktif is not None:
        upd["aktif"] = body.aktif
    if body.pin:
        if await pin_in_use(body.pin, exclude_id=id):
            raise HTTPException(400, "PIN sudah dipakai, pilih PIN lain")
        upd["pin_hash"] = hash_pin(body.pin)
    if upd:
        await db.employees.update_one({"id": id}, {"$set": upd})
    doc = await db.employees.find_one({"id": id}, {"_id": 0, "pin_hash": 0})
    return doc


# ---------- sync + import
async def _status() -> SyncStatus:
    doc = await db.sync_status.find_one({"_id": "main"}) or {}
    return SyncStatus(state=doc.get("state", "idle"), last_sync_at=doc.get("last_sync_at"),
                      message=doc.get("message", ""), rows=doc.get("rows", 0),
                      spreadsheet_url=spreadsheet_url(), tabs=[TAB_REPORTS, TAB_MONTHLY])


@router.get("/sync/status", response_model=SyncStatus)
async def sync_status(_: dict = Depends(require_owner)):
    return await _status()


@router.post("/sync", response_model=SyncStatus)
async def sync_now(_: dict = Depends(require_owner)):
    await run_sync()
    return await _status()


async def import_legacy() -> ImportResult:
    parsed: list[tuple[str, dict]] = []
    for outlet, tab in LEGACY_TABS.items():
        formulas = await read_values(tab, "A1:Z30000", "FORMULA")
        values = await read_values(tab, "A1:Z30000", "UNFORMATTED_VALUE")
        formatted = await read_values(tab, "A1:Z30000", "FORMATTED_VALUE")
        parsed += [(outlet, r) for r in parse_blocks(formulas, values, formatted)]
    # Idempotent per (outlet, sheet_row); soft-deleted ones count as imported so they never come back.
    existing = {(d.get("outlet", "PDW"), d["sheet_row"]) async for d in db.reports.find({"source": "import"}, {"sheet_row": 1, "outlet": 1})}
    now = datetime.now(timezone.utc).isoformat()
    docs = []
    for outlet, r in parsed:
        if (outlet, r["sheet_row"]) in existing:
            continue
        docs.append({
            **r, "id": str(uuid.uuid4()), "outlet": outlet, "aturan": dict(DEFAULT_RULES), "source": "import",
            "resolved": False, "created_at": now, "updated_at": now, "created_by": "Impor",
            "ringkasan": compute(r, r["harga"], DEFAULT_RULES),
        })
    if docs:
        await db.reports.insert_many(docs)
        await flag_import_chain()
    return ImportResult(found=len(parsed), inserted=len(docs), skipped=len(parsed) - len(docs),
                        flagged=sum(1 for d in docs if d["flags"]))


@router.post("/import", response_model=ImportResult)
async def import_now(_: dict = Depends(require_owner)):
    try:
        res = await import_legacy()
    except ConnectorError as exc:
        raise HTTPException(502, f"Gagal membaca Google Sheet: {exc}")
    if res.inserted:
        await run_sync()
    return res


# ---------- dashboard
def net(s: dict) -> float:
    """Owner-facing omset: already minus the value of this shift's leftovers (= penjualan bersih)."""
    return s.get("penjualan_bersih", s["omset"] - s.get("sisa_sekarang_nilai", 0))


def _week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


@router.get("/dashboard", response_model=Dashboard)
async def dashboard(outlet: str | None = None, _: dict = Depends(require_owner)):
    of = outlet_filter(outlet)
    reports = await db.reports.find({"tanggal": {"$ne": None}, **of, **ALIVE}, {"_id": 0, "pengeluaran": 0, "ringkasan.rincian": 0}).to_list(100000)
    flagged = await db.reports.count_documents({"flags.0": {"$exists": True}, "resolved": {"$ne": True}, **of, **ALIVE})
    today = date.fromisoformat(today_iso("Asia/Jakarta"))
    dates = sorted(r["tanggal"] for r in reports)
    # Anchor on today, or the last reported day if today has no data yet (keeps the KPIs meaningful).
    anchor = today if not dates or dates[-1] >= today.isoformat() else date.fromisoformat(dates[-1])

    def totals(label: str, start: date, end: date) -> PeriodTotals:
        sel = [r for r in reports if start.isoformat() <= r["tanggal"] <= end.isoformat()]
        return PeriodTotals(
            label=label, shifts=len(sel),
            omset=sum(net(r["ringkasan"]) for r in sel),
            pengeluaran=sum(r["ringkasan"]["total_pengeluaran"] for r in sel),
            setor=sum(r["ringkasan"]["jumlah_disetor"] for r in sel),
            qris=sum(r["ringkasan"]["qris"] for r in sel),
        )

    def series(keyfn, labelfn, keep: int) -> list[SeriesPoint]:
        g: dict[str, dict] = defaultdict(lambda: defaultdict(float))
        for r in reports:
            if r["tanggal"] > anchor.isoformat():
                continue
            k = keyfn(date.fromisoformat(r["tanggal"]))
            s = r["ringkasan"]
            g[k]["omset"] += net(s)
            g[k]["pengeluaran"] += s["total_pengeluaran"]
            g[k]["setor"] += s["jumlah_disetor"]
            g[k]["pagi" if r["shift"] == "Pagi" else "malam"] += net(s)
        keys = sorted(g)[-keep:]
        return [SeriesPoint(key=k, label=labelfn(k), **{f: g[k][f] for f in ("omset", "pengeluaran", "setor", "pagi", "malam")}) for k in keys]

    harian = series(lambda d: d.isoformat(), lambda k: f"{int(k[8:])}/{int(k[5:7])}", 31)
    mingguan = series(lambda d: _week_start(d).isoformat(), lambda k: f"Mg {int(k[8:])}/{int(k[5:7])}", 16)
    bulanan = series(lambda d: d.isoformat()[:7], lambda k: f"{MONTHS[int(k[5:])][:3]} {k[2:4]}", 12)

    compare = []
    for sh in ("Pagi", "Malam"):
        sel = [r for r in reports if r["shift"] == sh and r["tanggal"][:7] == anchor.isoformat()[:7]]
        om = sum(net(r["ringkasan"]) for r in sel)
        compare.append(ShiftCompare(shift=sh, shifts=len(sel), omset=om, rata_omset=om / len(sel) if sel else 0,
                                    setor=sum(r["ringkasan"]["jumlah_disetor"] for r in sel)))
    minus = sorted((r for r in reports if r["ringkasan"]["jumlah_disetor"] < 0), key=lambda r: r["tanggal"], reverse=True)[:15]
    return Dashboard(
        anchor=anchor.isoformat(),
        hari_ini=totals("Hari ini" if anchor == today else f"Hari terakhir ({anchor.isoformat()})", anchor, anchor),
        minggu_ini=totals("Minggu ini", _week_start(anchor), anchor),
        bulan_ini=totals(f"{MONTHS[anchor.month]} {anchor.year}", anchor.replace(day=1), anchor),
        harian=harian, mingguan=mingguan, bulanan=bulanan, shift_compare=compare,
        minus=[MinusItem(id=r["id"], outlet=r.get("outlet", "PDW"), tanggal=r["tanggal"], shift=r["shift"], kasir=r["kasir"],
                         jumlah_disetor=r["ringkasan"]["jumlah_disetor"]) for r in minus],
        flagged=flagged,
        koreksi_pending=await db.reports.count_documents({"koreksi.status": "menunggu", **of, **ALIVE}),
        total_reports=await db.reports.count_documents({**of, **ALIVE}),
    )


# ---------- stock evaluation
@router.get("/evaluasi", response_model=Evaluasi)
async def evaluasi(dari: str | None = None, sampai: str | None = None, masalah: bool = False,
                   outlet: str | None = None, _: dict = Depends(require_owner)):
    rows: list[EvalRow] = []
    pairs = await chain(outlet_filter(outlet))
    closed = await load_closed()
    pairs.sort(key=lambda p: (p[1]["tanggal"], 0 if p[1]["shift"] == "Pagi" else 1, p[1].get("outlet", "")))
    for prev, cur, adj in pairs:
        t = cur["tanggal"]
        if (dari and t < dari) or (sampai and t > sampai):
            continue
        ev = evaluate_pair(prev, cur, adj, closed)
        k = cur.get("koreksi") or {}
        if k.get("status") == "disetujui":
            ev["notes"].append("Koreksi stok disetujui pemilik")
        s = cur["ringkasan"]
        row = EvalRow(
            id=cur["id"], outlet=cur.get("outlet", "PDW"), tanggal=t, shift=cur["shift"], kasir=cur.get("kasir", ""), source=cur.get("source", "app"),
            prev_label=f"{prev.get('tanggal')} {prev['shift']} · {prev.get('kasir') or '-'}" if prev else None,
            ayam_diterima=ev["ayam_diterima"], stok_ayam=s["total_stok_ayam"], ayam_masuk=ev["ayam_masuk"],
            ayam_terjual=s["ayam_terjual"], sisa_ayam=cur.get("sisa_ayam", 0),
            beras_diterima=ev["beras_diterima"], stok_beras=cur.get("stok_beras", 0), beras_masuk=ev["beras_masuk"],
            beras_terpakai=cur.get("stok_beras", 0) - cur.get("sisa_beras", 0), sisa_beras=cur.get("sisa_beras", 0),
            produk_selisih=ev["produk_selisih"], issues=ev["issues"], notes=ev["notes"], nyambung=not ev["issues"],
            koreksi_status=k.get("status"), tutup=ev["tutup"],
        )
        rows.append(row)
    totals = EvalTotals(
        shifts=len(rows), tidak_nyambung=sum(1 for r in rows if not r.nyambung),
        ayam_masuk=sum(max(r.ayam_masuk or 0, 0) for r in rows), ayam_terjual=sum(r.ayam_terjual for r in rows),
        beras_masuk=sum(max(r.beras_masuk or 0, 0) for r in rows), beras_terpakai=sum(r.beras_terpakai for r in rows),
    )
    if masalah:
        rows = [r for r in rows if not r.nyambung]
    rows.reverse()
    return Evaluasi(rows=rows, totals=totals)
