from typing import Literal

from pydantic import BaseModel, Field


class Expense(BaseModel):
    nama: str
    jumlah: float = 0
    # Set when the row came from a scanned receipt: what the AI read (to show if the kasir changed it).
    struk_id: str | None = None
    ai_nama: str | None = None
    ai_jumlah: float | None = None
    # Owner check & balance per item
    dicek: bool = False
    dicek_oleh: str = ""
    dicek_at: str | None = None


class CorrectionRequest(BaseModel):
    """Kasir's proposed change to the locked carry-over numbers; applied only after owner approval."""
    sisa_ayam: float = 0
    sisa_beras: float = 0
    sisa_sebelumnya: dict[str, float] = Field(default_factory=dict)
    alasan: str = Field(min_length=3)


class Correction(CorrectionRequest):
    status: Literal["menunggu", "disetujui", "ditolak"] = "menunggu"
    diajukan_oleh: str = ""
    diajukan_at: str = ""
    diputuskan_at: str | None = None


class TransferSummary(BaseModel):
    id: str
    arah: Literal["masuk", "keluar"]
    outlet_lain: str
    ayam: float = 0
    beras: float = 0
    produk: dict[str, float] = Field(default_factory=dict)


class TransferInput(BaseModel):
    tanggal: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    setelah_shift: Literal["Pagi", "Malam"]
    dari: str
    ke: str
    ayam: float = Field(default=0, ge=0)
    beras: float = Field(default=0, ge=0)
    produk: dict[str, float] = Field(default_factory=dict)
    catatan: str = ""


class Transfer(TransferInput):
    id: str
    created_at: str


class TransferRequestInput(BaseModel):
    """Cashier asks to move stock from their own outlet (dari = session outlet, tanggal = today)."""
    setelah_shift: Literal["Pagi", "Malam"]
    ke: str
    ayam: float = Field(default=0, ge=0)
    beras: float = Field(default=0, ge=0)
    produk: dict[str, float] = Field(default_factory=dict)
    catatan: str = ""


class TransferRequest(TransferInput):
    id: str
    status: Literal["menunggu", "disetujui", "ditolak"]
    diajukan_oleh: str
    created_at: str
    transfer_id: str | None = None
    alasan_tolak: str = ""
    diputus_oleh: str = ""


class TolakInput(BaseModel):
    alasan: str = ""


class ClosureInput(BaseModel):
    outlet: str = ""  # forced to the session outlet for kasir
    tanggal: str = Field(default="", pattern=r"^(\d{4}-\d{2}-\d{2})?$")  # forced to today for kasir
    shift: Literal["Pagi", "Malam"]
    alasan: str = ""


class Closure(BaseModel):
    id: str
    outlet: str
    tanggal: str
    shift: Literal["Pagi", "Malam"]
    alasan: str = ""
    created_by: str
    created_role: str
    created_at: str


class Carry(BaseModel):
    from_id: str
    tanggal: str | None
    shift: str
    kasir: str = ""
    sisa_ayam: float = 0
    sisa_beras: float = 0
    sisa_sekarang: dict[str, float] = Field(default_factory=dict)
    transfers: list[TransferSummary] = Field(default_factory=list)
    qris_jam: str = ""  # last QRIS time of the previous shift
    qris: float = 0


class CarryResponse(BaseModel):
    carry: Carry | None
    expected: bool  # True when the found shift is the immediately previous slot


class ReportInput(BaseModel):
    outlet: str = "PDW"  # SDG | PDW | CBR — forced to the session outlet for employees
    tanggal: str | None = None  # YYYY-MM-DD
    shift: Literal["Pagi", "Malam"]
    kasir: str = Field(min_length=1)
    sisa_dari: str = ""
    stok_ayam: list[float] = Field(default_factory=list)
    stok_beras: float = 0
    sisa_ayam: float = 0
    sisa_beras: float = 0
    sisa_sebelumnya: dict[str, float] = Field(default_factory=dict)
    sisa_sekarang: dict[str, float] = Field(default_factory=dict)
    uang_kas_qty: float = 0
    sambal4_qty: float = 0
    kulit_extra_qty: float = 0
    nasi_porsi_manual: float | None = None
    ayam_terjual_manual: float | None = None
    qris: float = 0
    qris_jam: str = ""
    pengeluaran: list[Expense] = Field(default_factory=list)
    catatan: str = ""
    koreksi_usulan: CorrectionRequest | None = None  # input only — stored as Report.koreksi


class RincianItem(BaseModel):
    key: str
    label: str
    nilai: float
    rumus: str


class Summary(BaseModel):
    total_stok_ayam: float
    ayam_terjual: float
    nasi_porsi: float
    omset: float
    sisa_sekarang_nilai: float
    qris: float
    total_pengeluaran: float
    total_potongan: float
    jumlah_disetor: float
    setor_plus_qris: float
    penjualan_bersih: float
    bagian: float
    selisih_bagian: float
    terjual: dict[str, float]
    rincian: list[RincianItem]


class Report(ReportInput):
    kasir: str = ""  # imported legacy blocks may have no cashier name; input still requires one
    id: str
    tanggal_asli: str = ""
    harga: dict[str, float] = Field(default_factory=dict)
    source: Literal["import", "app"] = "app"
    sheet_row: int | None = None
    sheet_omset: float | None = None
    sheet_setor: float | None = None
    flags: list[str] = Field(default_factory=list)
    resolved: bool = False
    carry: Carry | None = None
    koreksi: Correction | None = None
    created_at: str
    updated_at: str
    ringkasan: Summary


class PreviewRequest(ReportInput):
    shift: Literal["Pagi", "Malam"] = "Pagi"
    kasir: str = ""


class ResolveRequest(BaseModel):
    resolved: bool = True


class CorrectionDecision(BaseModel):
    action: Literal["setujui", "tolak"]


class ProdukSelisih(BaseModel):
    key: str
    label: str
    diserahkan: float
    diterima: float


class EvalRow(BaseModel):
    id: str
    outlet: str
    tanggal: str | None
    shift: str
    kasir: str
    source: str
    prev_label: str | None
    ayam_diterima: float | None
    stok_ayam: float
    ayam_masuk: float | None
    ayam_terjual: float
    sisa_ayam: float
    beras_diterima: float | None
    stok_beras: float
    beras_masuk: float | None
    beras_terpakai: float
    sisa_beras: float
    produk_selisih: list[ProdukSelisih]
    issues: list[str]
    notes: list[str]
    nyambung: bool
    koreksi_status: str | None
    tutup: list[str] = Field(default_factory=list)  # closed slots skipped right before this shift


class EvalTotals(BaseModel):
    shifts: int
    tidak_nyambung: int
    ayam_masuk: float
    ayam_terjual: float
    beras_masuk: float
    beras_terpakai: float


class Evaluasi(BaseModel):
    rows: list[EvalRow]
    totals: EvalTotals


class DraftInput(BaseModel):
    report: dict  # the full ReportInput form state, kept loose so half-filled forms save fine
    applied_beras: float = 0


class Draft(DraftInput):
    updated_at: str


class CekItemInput(BaseModel):
    index: int = Field(ge=0)
    dicek: bool


class CekStrukInfo(BaseModel):
    id: str
    toko: str = ""
    total: float | None = None


class CekStrukReport(BaseModel):
    id: str
    outlet: str
    tanggal: str | None
    shift: str
    kasir: str
    source: str
    pengeluaran: list[Expense]
    total: float
    dicek: int
    struk: list[CekStrukInfo]


class CekStrukList(BaseModel):
    reports: list[CekStrukReport]
    item_total: int
    item_dicek: int
