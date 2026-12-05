"""Parse the legacy 30-row shift blocks of the 'HC PDW' tab into structured reports."""

import re
from collections import defaultdict
from datetime import date, timedelta

from lib.calc import DEFAULT_PRICES, DEFAULT_RULES, compute, rp

# outlet code -> legacy tab (read-only)
LEGACY_TABS = {"PDW": "HC PDW", "SDG": "HC SDG", "CBR": "HC CIBIRU"}
MONTHS = {
    "januari": 1, "februari": 2, "maret": 3, "april": 4, "mei": 5, "juni": 6, "juli": 7,
    "agustus": 8, "september": 9, "oktober": 10, "november": 11, "desember": 12,
}
PRODUCT_KEYS = {
    "paket a": "paket_a", "paket b": "paket_b", "paket c": "paket_c", "sambal": "sambal",
    "nasi": "nasi", "kulit crispy": "kulit", "kulit": "kulit", "ceker": "ceker",
    "usus crispy": "usus", "usus": "usus", "kailan": "kailan",
}


def _low(x) -> str:
    return re.sub(r"\s+", " ", x).strip().lower() if isinstance(x, str) else ""


def _num(x) -> float:
    if isinstance(x, bool):
        return 0.0
    if isinstance(x, (int, float)):
        return float(x)
    if isinstance(x, str):
        s = x.strip().replace(".", "").replace(",", ".")
        try:
            return float(s) if s else 0.0
        except ValueError:
            return 0.0
    return 0.0


def _parse_date(raw, raw_fmt: str) -> tuple[date | None, bool]:
    """Returns (date, is_complete)."""
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        if raw > 30000:
            return date(1899, 12, 30) + timedelta(days=int(raw)), True
        return None, False
    s = _low(raw_fmt or raw)
    m = re.search(r"(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})", s)
    if m:
        try:
            return date(int(m[3]), int(m[2]), int(m[1])), True
        except ValueError:
            return None, False
    m = re.search(r"(\d{1,2})\s+([a-z]+)\s+(\d{4})", s)
    if m and m[2] in MONTHS:
        try:
            return date(int(m[3]), MONTHS[m[2]], int(m[1])), True
        except ValueError:
            return None, False
    return None, False


def _day_only(raw, raw_fmt: str) -> int | None:
    s = str(raw_fmt or raw).strip()
    return int(s) if s.isdigit() and 1 <= int(s) <= 31 else None


def _amount_col(values: list[list], i: int, c: int) -> int:
    """First 'Jumlah…' header right of a 'Pengeluaran' header (before the next 'Pengeluaran')."""
    row = values[i] if i < len(values) else []
    for k in range(c + 1, min(c + 6, len(row))):
        lab = _low(row[k])
        if lab == "pengeluaran":
            break
        if lab.startswith("jumlah"):
            return k
    return c + 1


def parse_blocks(formulas: list[list], values: list[list], formatted: list[list]) -> list[dict]:
    def cell(grid, i, j):
        if 0 <= i < len(grid) and j < len(grid[i]):
            return grid[i][j]
        return ""

    starts = [i for i, r in enumerate(values) if r and _low(r[0]).startswith("stok ayam")]
    reports: list[dict] = []
    last_date: date | None = None
    for n, s in enumerate(starts):
        end = starts[n + 1] - 4 if n + 1 < len(starts) else min(len(values), s + 26)
        flags: list[str] = []
        # --- header: date, shift, kasir
        kasir = ""
        for i in range(s - 4, s):
            for j in range(len(values[i]) if 0 <= i < len(values) else 0):
                if _low(cell(values, i, j)).startswith("petugas counter"):
                    kasir = str(cell(values, i + 1, j)).strip()
        raw_date, raw_fmt = cell(values, s - 3, 0), str(cell(formatted, s - 3, 0))
        d, complete = _parse_date(raw_date, raw_fmt)
        if not complete:
            day = _day_only(raw_date, raw_fmt)
            if day and last_date:
                guess = last_date.replace(day=1)
                if day < last_date.day - 3:
                    guess = (guess + timedelta(days=32)).replace(day=1)
                try:
                    d = guess.replace(day=day)
                except ValueError:
                    d = None
                flags.append(f"Tanggal di sheet hanya '{raw_fmt}', diperkirakan {d.isoformat() if d else '-'}")
            else:
                flags.append(f"Tanggal tidak terbaca: '{raw_fmt}'")
        elif last_date and abs((d - last_date).days) > 5:
            flags.append(f"Tanggal '{raw_fmt}' tidak urut dengan laporan sebelumnya ({last_date.isoformat()})")
        if d and complete:
            last_date = d
        elif d and not last_date:
            last_date = d
        shift_raw = _low(cell(values, s - 2, 2))
        if shift_raw in ("siang", "pagi"):
            shift = "Pagi"
        elif shift_raw == "malam":
            shift = "Malam"
        else:
            shift = "Pagi"
            flags.append(f"Shift tidak jelas: '{cell(values, s - 2, 2)}'")
        if not kasir:
            flags.append("Nama kasir kosong")

        # --- stock
        f_stok = cell(formulas, s, 1)
        if isinstance(f_stok, str) and f_stok.startswith("=") and not re.search(r"[A-Za-z]", f_stok[1:]):
            parts = [(-1 if sign == "-" else 1) * _num(x) for sign, x in re.findall(r"([+-]?)\s*(\d+(?:\.\d+)?)", f_stok)]
        else:
            parts = [_num(cell(values, s, 1))]
        # Value cells follow their labels ("STOK AYAM", "STOK Beras", "SISA AYAM", "SISA BERAS"); columns differ per tab.
        stock_vals: dict[str, float] = {}
        row_s = values[s] if s < len(values) else []
        for j, c in enumerate(row_s):
            lab = _low(c)
            for key in ("stok ayam", "stok beras", "sisa ayam", "sisa beras"):
                if lab.startswith(key) and key not in stock_vals:
                    for k in (j + 1, j + 2):
                        nxt = cell(values, s, k)
                        if nxt != "" and not (isinstance(nxt, str) and _low(nxt).startswith(("stok", "sisa"))):
                            stock_vals[key] = _num(nxt)
                            break
                    else:
                        stock_vals[key] = 0.0
        prices = dict(DEFAULT_PRICES)
        rows: dict[str, int] = {}
        for i in range(s, end):
            a = _low(cell(values, i, 0))
            for key, lab in (("ayam", "ayam utuh"), ("kas", "uang kas"), ("nasi", "nasi"),
                             ("sambal4", "sambal 4 rasa"), ("kulit", "kulit crispy"), ("omset", "omset"),
                             ("setor", "jumlah di setor")):
                if a == lab and key not in rows:
                    rows[key] = i
            if a.startswith("sisa") and "prev" not in rows:
                rows["prev"] = i
            if "exp" not in rows:
                cols = [j for j in range(6, len(values[i]) if i < len(values) else 0) if _low(cell(values, i, j)) == "pengeluaran"]
                if cols:
                    rows["exp"] = i
                    exp_cols = cols[:2]
                    # amount column = first "Jumlah" header to the right of each "Pengeluaran" header
                    exp_amt = [_amount_col(values, i, c) for c in exp_cols]
            if a == "uraian pendapatan" and "amount_col" not in rows:
                rows["amount_col"] = next((j for j in range(1, 8) if _low(cell(values, i, j)) == "jumlah"), 4)
        c1 = exp_cols[0] if "exp" in rows else 7
        c2 = exp_cols[1] if "exp" in rows and len(exp_cols) > 1 else c1 + 2
        a1 = exp_amt[0] if "exp" in rows else c1 + 1
        a2 = exp_amt[1] if "exp" in rows and len(exp_amt) > 1 else c2 + 1
        # leftover product labels sit somewhere between the two expense columns
        label_col = next((j for j in range(c1 + 1, c2) for i in range(s, rows.get("exp", s + 9))
                          if PRODUCT_KEYS.get(_low(cell(values, i, j)))), c1 + 1)
        if "exp" in rows:
            for i in range(rows["exp"] + 1, end):
                if _low(cell(values, i, c1)) == "total":
                    rows["total"] = i
                    break
        missing = [k for k in ("ayam", "omset", "exp", "total", "setor") if k not in rows]
        if missing:
            flags.append("Struktur blok tidak lengkap: " + ", ".join(missing))

        # --- previous-shift leftovers
        prev: dict[str, float] = {}
        sisa_dari = ""
        if "prev" in rows:
            lab = str(cell(values, rows["prev"], 0)).strip()
            sisa_dari = re.sub(r"(?i)^sisa\s*", "", lab).strip()
            if _low(sisa_dari) == "shift sebelumnya":
                sisa_dari = ""
            for i in range(rows["prev"], rows.get("kas", rows["prev"] + 10)):
                lab_b, qty = _low(cell(values, i, 1)), _num(cell(values, i, 2))
                key = PRODUCT_KEYS.get(lab_b)
                if key:
                    prev[key] = prev.get(key, 0) + qty
                    pr = _num(cell(values, i, 3))
                    if pr:
                        prices[key] = pr
                elif qty:
                    flags.append(f"Sisa sebelumnya tanpa nama produk: {qty:g} x {rp(_num(cell(values, i, 3)))}")
        if "ayam" in rows and _num(cell(values, rows["ayam"], 3)):
            prices["ayam_utuh"] = _num(cell(values, rows["ayam"], 3))
        for key, pkey in (("kas", "uang_kas"), ("nasi", "nasi_porsi"), ("sambal4", "sambal4"), ("kulit", "kulit_extra")):
            if key in rows and _num(cell(values, rows[key], 3)):
                prices[pkey] = _num(cell(values, rows[key], 3))

        # --- current leftovers (I/J/K above the expense header)
        now: dict[str, float] = {}
        for i in range(s, rows.get("exp", s + 9)):
            key = PRODUCT_KEYS.get(_low(cell(values, i, label_col)))
            if key:
                now[key] = now.get(key, 0) + _num(cell(values, i, c2))

        # --- expenses + QRIS
        qris, qris_jam = 0.0, ""
        expenses: list[dict] = []
        if "exp" in rows and "total" in rows:
            for i in range(rows["exp"] + 1, rows["total"]):
                h_raw, i_val = cell(values, i, c1), cell(values, i, a1)
                h = _low(h_raw)
                if h == "qris":
                    qris = _num(i_val)
                    qris_jam = str(cell(formatted, i, c1 - 1)).strip()
                elif not h.startswith("sisa") and _num(i_val):
                    expenses.append({"nama": str(h_raw).strip() or "Tanpa nama", "jumlah": _num(i_val)})
                j_raw, k_val = cell(values, i, c2), cell(values, i, a2)
                if _num(k_val):
                    expenses.append({"nama": str(j_raw).strip() or "Tanpa nama", "jumlah": _num(k_val)})

        report = {
            "tanggal": d.isoformat() if d else None,
            "tanggal_asli": raw_fmt,
            "shift": shift,
            "kasir": kasir.title(),
            "sisa_dari": sisa_dari.title(),
            "stok_ayam": parts,
            "stok_beras": stock_vals.get("stok beras", 0.0),
            "sisa_ayam": stock_vals.get("sisa ayam", 0.0),
            "sisa_beras": stock_vals.get("sisa beras", 0.0),
            "sisa_sebelumnya": prev,
            "sisa_sekarang": now,
            "uang_kas_qty": _num(cell(values, rows["kas"], 2)) if "kas" in rows else 0,
            "sambal4_qty": _num(cell(values, rows["sambal4"], 2)) if "sambal4" in rows else 0,
            "kulit_extra_qty": _num(cell(values, rows["kulit"], 2)) if "kulit" in rows else 0,
            "nasi_porsi_manual": None,
            "ayam_terjual_manual": None,
            "qris": qris,
            "qris_jam": qris_jam,
            "pengeluaran": expenses,
            "catatan": "",
            "harga": prices,
            "sheet_row": s + 1,
        }
        # Faithful nasi: the sheet formula is sometimes overwritten with a typed number.
        if "nasi" in rows:
            sheet_nasi = _num(cell(values, rows["nasi"], 2))
            calc_nasi = (report["stok_beras"] - report["sisa_beras"]) * DEFAULT_RULES["porsi_per_liter"]
            if abs(sheet_nasi - calc_nasi) > 0.01:
                report["nasi_porsi_manual"] = sheet_nasi
        # Same for "AYAM UTUH" qty (formula stok - sisa, sometimes typed over).
        if "ayam" in rows:
            sheet_ayam = _num(cell(values, rows["ayam"], 2))
            if abs(sheet_ayam - (sum(parts) - report["sisa_ayam"])) > 0.01:
                report["ayam_terjual_manual"] = sheet_ayam
        summary = compute(report, prices, DEFAULT_RULES)
        amt = rows.get("amount_col", 4)
        sheet_omset = _num(cell(values, rows["omset"], amt)) if "omset" in rows else None
        sheet_setor = _num(cell(values, rows["setor"], 2)) if "setor" in rows else None
        if sheet_omset is not None and abs(sheet_omset - summary["omset"]) > 1:
            flags.append(f"Omset di sheet {rp(sheet_omset)} beda dengan hitungan {rp(summary['omset'])}")
        if sheet_setor is not None and abs(sheet_setor - summary["jumlah_disetor"]) > 1:
            flags.append(f"Setor di sheet {rp(sheet_setor)} beda dengan hitungan {rp(summary['jumlah_disetor'])}")
        report["sheet_omset"] = sheet_omset
        report["sheet_setor"] = sheet_setor
        report["flags"] = flags
        reports.append(report)

    groups: dict[tuple, list[dict]] = defaultdict(list)
    for r in reports:
        if r["tanggal"]:
            groups[(r["tanggal"], r["shift"])].append(r)
    for (tgl, sh), items in groups.items():
        if len(items) > 1:
            rows_txt = ", ".join(str(x["sheet_row"]) for x in items)
            for x in items:
                x["flags"].append(f"Tanggal & shift ganda ({tgl} {sh}) — baris sheet {rows_txt}")
    return reports
