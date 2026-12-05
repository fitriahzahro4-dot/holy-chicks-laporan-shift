"""Shift-report math — mirrors the formulas in the original 'HC PDW' blocks."""

from typing import Any

# Items that can be left over between shifts (rows "Sisa ..." in the sheet).
PRODUCTS: list[tuple[str, str]] = [
    ("paket_a", "Paket A"),
    ("paket_b", "Paket B"),
    ("paket_c", "Paket C"),
    ("sambal", "Sambal"),
    ("nasi", "Nasi"),
    ("kulit", "Kulit Crispy"),
    ("ceker", "Ceker"),
    ("usus", "Usus Crispy"),
    ("kailan", "Kailan"),
]
PRODUCT_LABEL = dict(PRODUCTS)

DEFAULT_PRICES: dict[str, float] = {
    "ayam_utuh": 90000,
    "paket_a": 10000,
    "paket_b": 8000,
    "paket_c": 7000,
    "sambal": 3000,
    "nasi": 3000,
    "kulit": 3000,
    "ceker": 1000,
    "usus": 3000,
    "kailan": 3000,
    "uang_kas": 250000,
    "nasi_porsi": 3000,
    "sambal4": 3000,
    "kulit_extra": 2000,
}
PRICE_LABEL: dict[str, str] = {
    "ayam_utuh": "Ayam utuh (per ekor)",
    **{k: f"{v} (sisa)" for k, v in PRODUCTS},
    "uang_kas": "Uang kas (per unit)",
    "nasi_porsi": "Nasi (per porsi)",
    "sambal4": "Sambal 4 rasa",
    "kulit_extra": "Kulit crispy (tambahan)",
}
DEFAULT_RULES: dict[str, float] = {
    "porsi_per_liter": 8,  # NASI qty = (stok beras - sisa beras) x 8
    "paket_a_per_ayam": 6,
    "paket_b_per_ayam": 2,
    "paket_c_per_ayam": 2,
    "persen_bagi": 70,  # N24 = (omset - sisa) x 70%
}


def _n(x: Any) -> float:
    try:
        return float(x or 0)
    except (TypeError, ValueError):
        return 0.0


def rp(x: float) -> str:
    return "Rp" + f"{round(x):,}".replace(",", ".")


def compute(r: dict, prices: dict, rules: dict) -> dict:
    p = {**DEFAULT_PRICES, **(prices or {})}
    ru = {**DEFAULT_RULES, **(rules or {})}
    prev = {k: _n(v) for k, v in (r.get("sisa_sebelumnya") or {}).items()}
    now = {k: _n(v) for k, v in (r.get("sisa_sekarang") or {}).items()}

    total_stok = sum(_n(x) for x in (r.get("stok_ayam") or []))
    ayam_manual = r.get("ayam_terjual_manual")
    ayam = _n(ayam_manual) if ayam_manual is not None else total_stok - _n(r.get("sisa_ayam"))
    ayam_nilai = ayam * p["ayam_utuh"]
    beras_terpakai = _n(r.get("stok_beras")) - _n(r.get("sisa_beras"))
    manual = r.get("nasi_porsi_manual")
    nasi_porsi = _n(manual) if manual is not None else beras_terpakai * ru["porsi_per_liter"]
    nasi_nilai = nasi_porsi * p["nasi_porsi"]
    prev_nilai = sum(prev.get(k, 0) * p[k] for k, _ in PRODUCTS)
    kas_nilai = _n(r.get("uang_kas_qty")) * p["uang_kas"]
    sambal4 = _n(r.get("sambal4_qty"))
    sambal4_nilai = sambal4 * p["sambal4"]
    kulit_extra_nilai = _n(r.get("kulit_extra_qty")) * p["kulit_extra"]
    omset = ayam_nilai + prev_nilai + kas_nilai + nasi_nilai + sambal4_nilai + kulit_extra_nilai

    now_nilai = sum(now.get(k, 0) * p[k] for k, _ in PRODUCTS)
    qris = _n(r.get("qris"))
    pengeluaran = sum(_n(e.get("jumlah")) for e in (r.get("pengeluaran") or []))
    potongan = qris + now_nilai + pengeluaran
    setor = omset - potongan
    bersih = omset - now_nilai
    bagian = bersih * ru["persen_bagi"] / 100

    terjual = {
        "paket_a": ru["paket_a_per_ayam"] * ayam + prev.get("paket_a", 0) - now.get("paket_a", 0),
        "paket_b": ru["paket_b_per_ayam"] * ayam + prev.get("paket_b", 0) - now.get("paket_b", 0),
        "paket_c": ru["paket_c_per_ayam"] * ayam + prev.get("paket_c", 0) - now.get("paket_c", 0),
        "sambal": sambal4 + prev.get("sambal", 0) - now.get("sambal", 0),
        "nasi": nasi_porsi + prev.get("nasi", 0) - now.get("nasi", 0),
        "kulit": prev.get("kulit", 0) - now.get("kulit", 0),
        "ceker": prev.get("ceker", 0) - now.get("ceker", 0),
    }

    nasi_rumus = (
        f"{nasi_porsi:g} porsi (diisi manual) x {rp(p['nasi_porsi'])}"
        if manual is not None
        else f"({_n(r.get('stok_beras')):g} - {_n(r.get('sisa_beras')):g}) liter x {ru['porsi_per_liter']:g} porsi x {rp(p['nasi_porsi'])}"
    )
    rincian = [
        {"key": "ayam", "label": "Ayam utuh", "nilai": ayam_nilai,
         "rumus": (f"{ayam:g} ekor (diisi manual) x {rp(p['ayam_utuh'])}" if ayam_manual is not None
                   else f"({total_stok:g} stok - {_n(r.get('sisa_ayam')):g} sisa) = {ayam:g} ekor x {rp(p['ayam_utuh'])}")},
        {"key": "sisa_sebelumnya", "label": "Sisa shift sebelumnya", "nilai": prev_nilai,
         "rumus": " + ".join(f"{prev[k]:g} {PRODUCT_LABEL[k]} x {rp(p[k])}" for k, _ in PRODUCTS if prev.get(k)) or "tidak ada sisa"},
        {"key": "uang_kas", "label": "Uang kas", "nilai": kas_nilai,
         "rumus": f"{_n(r.get('uang_kas_qty')):g} x {rp(p['uang_kas'])}"},
        {"key": "nasi", "label": "Nasi", "nilai": nasi_nilai, "rumus": nasi_rumus},
        {"key": "sambal4", "label": "Sambal 4 rasa", "nilai": sambal4_nilai, "rumus": f"{sambal4:g} x {rp(p['sambal4'])}"},
        {"key": "kulit_extra", "label": "Kulit crispy (tambahan)", "nilai": kulit_extra_nilai,
         "rumus": f"{_n(r.get('kulit_extra_qty')):g} x {rp(p['kulit_extra'])}"},
        {"key": "omset", "label": "OMSET", "nilai": omset, "rumus": "Ayam + sisa sebelumnya + uang kas + nasi + sambal 4 rasa + kulit"},
        {"key": "sisa_sekarang", "label": "Nilai sisa shift sekarang", "nilai": now_nilai,
         "rumus": " + ".join(f"{now[k]:g} {PRODUCT_LABEL[k]} x {rp(p[k])}" for k, _ in PRODUCTS if now.get(k)) or "tidak ada sisa"},
        {"key": "qris", "label": "QRIS", "nilai": qris, "rumus": "Total pembayaran QRIS"},
        {"key": "pengeluaran", "label": "Total pengeluaran", "nilai": pengeluaran,
         "rumus": f"Jumlah {len(r.get('pengeluaran') or [])} item pengeluaran"},
        {"key": "potongan", "label": "Total potongan", "nilai": potongan, "rumus": "QRIS + nilai sisa sekarang + pengeluaran"},
        {"key": "setor", "label": "JUMLAH DISETOR (tunai)", "nilai": setor, "rumus": "Omset - total potongan"},
        {"key": "setor_qris", "label": "Setor + QRIS", "nilai": setor + qris, "rumus": "Jumlah disetor + QRIS"},
        {"key": "bersih", "label": "Penjualan bersih", "nilai": bersih, "rumus": "Omset - nilai sisa sekarang"},
        {"key": "bagian", "label": f"Bagian {ru['persen_bagi']:g}%", "nilai": bagian,
         "rumus": f"Penjualan bersih x {ru['persen_bagi']:g}%"},
        {"key": "selisih", "label": f"Selisih (setor+QRIS) vs {ru['persen_bagi']:g}%", "nilai": setor + qris - bagian,
         "rumus": f"(Setor + QRIS) - bagian {ru['persen_bagi']:g}%"},
    ]
    return {
        "total_stok_ayam": total_stok,
        "ayam_terjual": ayam,
        "nasi_porsi": nasi_porsi,
        "omset": omset,
        "sisa_sekarang_nilai": now_nilai,
        "qris": qris,
        "total_pengeluaran": pengeluaran,
        "total_potongan": potongan,
        "jumlah_disetor": setor,
        "setor_plus_qris": setor + qris,
        "penjualan_bersih": bersih,
        "bagian": bagian,
        "selisih_bagian": setor + qris - bagian,
        "terjual": terjual,
        "rincian": rincian,
    }
