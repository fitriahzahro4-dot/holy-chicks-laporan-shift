"""Shift-to-shift carry-over: what one shift hands over (sisa) must be what the next shift receives."""

from datetime import date, timedelta

from lib.calc import PRODUCT_LABEL
from lib.db import ALIVE, db

CHAIN_PREFIX = "Sisa tidak nyambung: "


def order_key(r: dict) -> tuple:
    return (r.get("tanggal") or "", 0 if r.get("shift") == "Pagi" else 1, r.get("sheet_row") or 0, r.get("created_at") or "")


def expected_prev_slot(tanggal: str, shift: str) -> tuple[str, str]:
    if shift == "Malam":
        return tanggal, "Pagi"
    return (date.fromisoformat(tanggal) - timedelta(days=1)).isoformat(), "Malam"


def slot_key(tanggal: str | None, shift: str | None) -> tuple:
    return (tanggal or "", 0 if shift == "Pagi" else 1)


def slots_between(prev_t: str, prev_s: str, t: str, s: str, cap: int = 62) -> list[tuple[str, str]]:
    """Shift slots strictly between (prev_t, prev_s) and (t, s), oldest first (at most `cap`)."""
    out: list[tuple[str, str]] = []
    cur = (t, s)
    while len(out) < cap:
        cur = expected_prev_slot(*cur)
        if slot_key(*cur) <= slot_key(prev_t, prev_s):
            break
        out.append(cur)
    return out[::-1]


async def load_closed(outlet: str | None = None) -> set[tuple[str, str, str]]:
    """{(outlet, tanggal, shift)} the owner/kasir marked as closed (no report expected)."""
    q = {**ALIVE, **({"outlet": outlet} if outlet else {})}
    return {(c["outlet"], c["tanggal"], c["shift"]) for c in await db.closures.find(q, {"_id": 0}).to_list(100000)}


def split_gap(outlet: str, prev: dict, cur: dict, closed: set) -> tuple[list[tuple[str, str]], list[tuple[str, str]], bool]:
    """(closed slots, unreported slots, gap truncated) between two reports of one outlet."""
    if not (prev.get("tanggal") and cur.get("tanggal")):
        return [], [], False
    gap = slots_between(prev["tanggal"], prev["shift"], cur["tanggal"], cur["shift"])
    tutup = [g for g in gap if (outlet, *g) in closed]
    return tutup, [g for g in gap if (outlet, *g) not in closed], len(gap) >= 62


async def load_transfers() -> list[dict]:
    return await db.transfers.find(ALIVE, {"_id": 0}).to_list(100000)


def transfer_adjust(transfers: list[dict], outlet: str, after: tuple, before: tuple) -> dict:
    """Net stock moved into `outlet` by transfers recorded after slot `after` and before slot `before`."""
    adj: dict = {"ayam": 0.0, "beras": 0.0, "produk": {}, "list": []}
    for t in transfers:
        k = slot_key(t["tanggal"], t["setelah_shift"])
        if not (after <= k < before) or outlet not in (t["dari"], t["ke"]):
            continue
        sign = 1 if t["ke"] == outlet else -1
        adj["ayam"] += sign * t.get("ayam", 0)
        adj["beras"] += sign * t.get("beras", 0)
        for pk, q in (t.get("produk") or {}).items():
            adj["produk"][pk] = adj["produk"].get(pk, 0) + sign * q
        adj["list"].append({
            "id": t["id"], "arah": "masuk" if sign > 0 else "keluar", "outlet_lain": t["dari"] if sign > 0 else t["ke"],
            "ayam": t.get("ayam", 0), "beras": t.get("beras", 0), "produk": {k2: v for k2, v in (t.get("produk") or {}).items() if v},
        })
    return adj


def transfer_note(x: dict) -> str:
    parts = [f"{x['ayam']:g} ayam" if x["ayam"] else "", f"{x['beras']:g} L beras" if x["beras"] else ""]
    parts += [f"{v:g} {PRODUCT_LABEL.get(k, k)}" for k, v in x["produk"].items()]
    what = ", ".join(p for p in parts if p) or "-"
    return f"Pindah stok {'masuk dari' if x['arah'] == 'masuk' else 'keluar ke'} {x['outlet_lain']}: {what}"


def carry_from(prev: dict, adj: dict | None = None) -> dict:
    adj = adj or {"ayam": 0, "beras": 0, "produk": {}, "list": []}
    sisa = {k: float(v) for k, v in (prev.get("sisa_sekarang") or {}).items() if v}
    for k, v in adj["produk"].items():
        sisa[k] = sisa.get(k, 0) + v
    return {
        "from_id": prev["id"],
        "tanggal": prev.get("tanggal"),
        "shift": prev["shift"],
        "kasir": prev.get("kasir", ""),
        "sisa_ayam": float(prev.get("sisa_ayam") or 0) + adj["ayam"],
        "sisa_beras": float(prev.get("sisa_beras") or 0) + adj["beras"],
        "sisa_sekarang": {k: v for k, v in sisa.items() if v},
        "transfers": adj["list"],
        "qris_jam": str(prev.get("qris_jam") or ""),
        "qris": float((prev.get("ringkasan") or {}).get("qris") or prev.get("qris") or 0),
    }


async def carry_for(tanggal: str, shift: str, outlet: str) -> dict | None:
    """What the (tanggal, shift) shift of `outlet` must receive: previous sisa +/- transfers in between."""
    prev = await previous_of(tanggal, shift, outlet)
    if not prev:
        return None
    adj = transfer_adjust(await load_transfers(), outlet, slot_key(prev.get("tanggal"), prev["shift"]), slot_key(tanggal, shift))
    return carry_from(prev, adj)


async def previous_of(tanggal: str, shift: str, outlet: str, exclude_id: str | None = None) -> dict | None:
    """Latest alive report of the same outlet strictly before (tanggal, shift)."""
    lo = (date.fromisoformat(tanggal) - timedelta(days=30)).isoformat()
    q: dict = {"tanggal": {"$gte": lo, "$lte": tanggal}, "outlet": outlet, **ALIVE}
    if exclude_id:
        q["id"] = {"$ne": exclude_id}
    me = (tanggal, 0 if shift == "Pagi" else 1)
    cands = [r for r in await db.reports.find(q, {"_id": 0}).to_list(500) if order_key(r)[:2] < me]
    return max(cands, key=order_key) if cands else None


def evaluate_pair(prev: dict | None, cur: dict, adj: dict | None = None, closed: set | None = None) -> dict:
    """Compare what `prev` handed over (+/- transfers `adj`) with what `cur` received."""
    stok = cur.get("stok_ayam") or []
    total_ayam = sum(stok)
    out: dict = {"issues": [], "notes": [], "produk_selisih": [], "tutup": []}
    if prev is None:
        out.update(ayam_diterima=None, ayam_masuk=None, beras_diterima=None, beras_masuk=None)
        out["notes"].append("Tidak ada laporan shift sebelumnya")
        return out
    adj = adj or {"ayam": 0, "beras": 0, "produk": {}, "list": []}
    p_ayam = float(prev.get("sisa_ayam") or 0) + adj["ayam"]
    p_beras = float(prev.get("sisa_beras") or 0) + adj["beras"]
    out["notes"] += [transfer_note(x) for x in adj["list"]]
    out["ayam_diterima"] = p_ayam
    out["beras_diterima"] = p_beras
    if cur.get("source") == "app" and stok:
        received = stok[0]
        out["ayam_masuk"] = total_ayam - received
        if abs(received - p_ayam) > 0.01:
            out["issues"].append(f"Sisa ayam diterima {received:g}, shift lalu menyerahkan {p_ayam:g}")
    else:  # legacy sheet only kept the total stock
        out["ayam_masuk"] = total_ayam - p_ayam
        if total_ayam < p_ayam - 0.01:
            out["issues"].append(f"Stok ayam {total_ayam:g} lebih kecil dari sisa ayam shift lalu {p_ayam:g}")
    beras = float(cur.get("stok_beras") or 0)
    out["beras_masuk"] = beras - p_beras
    if beras < p_beras - 0.01:
        out["issues"].append(f"Stok beras {beras:g} lebih kecil dari sisa beras shift lalu {p_beras:g}")
    handed = dict(prev.get("sisa_sekarang") or {})
    for k, v in adj["produk"].items():
        handed[k] = float(handed.get(k) or 0) + v
    got = cur.get("sisa_sebelumnya") or {}
    for k in PRODUCT_LABEL:
        a, b = float(handed.get(k) or 0), float(got.get(k) or 0)
        if abs(a - b) > 0.01:
            out["produk_selisih"].append({"key": k, "label": PRODUCT_LABEL[k], "diserahkan": a, "diterima": b})
    if out["produk_selisih"]:
        out["issues"].append("Sisa produk beda: " + ", ".join(
            f"{x['label']} diserahkan {x['diserahkan']:g} diterima {x['diterima']:g}" for x in out["produk_selisih"]))
    tutup, lain, cut = split_gap(cur.get("outlet") or "PDW", prev, cur, closed or set())
    out["tutup"] = [f"{t} {sh}" for t, sh in tutup]
    if tutup:
        out["notes"].append("Outlet tutup, dilewati: " + ", ".join(out["tutup"]))
    if lain:
        what = ", ".join(f"{t} {sh}" for t, sh in lain) if len(lain) <= 3 else f"{len(lain)}{'+' if cut else ''} shift"
        out["notes"].append(f"Tanpa laporan: {what} (shift sebelumnya yang tercatat: {prev.get('tanggal')} {prev.get('shift')})")
    return out


async def chain(outlet_q: dict | None = None) -> list[tuple[dict | None, dict, dict | None]]:
    """(previous, current, transfer adjustment) triples; each outlet is its own chain."""
    transfers = await load_transfers()
    reports = await db.reports.find({"tanggal": {"$ne": None}, **(outlet_q or {}), **ALIVE}, {"_id": 0}).to_list(100000)
    reports.sort(key=lambda r: (r.get("outlet") or "", *order_key(r)))
    out: list[tuple[dict | None, dict, dict | None]] = []
    for i, r in enumerate(reports):
        prev = reports[i - 1] if i and reports[i - 1].get("outlet") == r.get("outlet") else None
        adj = transfer_adjust(transfers, r.get("outlet") or "PDW", slot_key(prev.get("tanggal"), prev["shift"]),
                              slot_key(r["tanggal"], r["shift"])) if prev and transfers else None
        out.append((prev, r, adj))
    return out


async def flag_import_chain() -> int:
    """Add/refresh the 'sisa tidak nyambung' flag on imported reports. Returns how many are flagged."""
    n = 0
    for prev, cur, adj in await chain():
        if cur.get("source") != "import":
            continue
        ev = evaluate_pair(prev, cur, adj)
        flags = [f for f in cur.get("flags") or [] if not f.startswith(CHAIN_PREFIX)]
        if ev["issues"]:
            flags.append(CHAIN_PREFIX + "; ".join(ev["issues"]))
            n += 1
        if flags != (cur.get("flags") or []):
            await db.reports.update_one({"id": cur["id"]}, {"$set": {"flags": flags}})
    return n
