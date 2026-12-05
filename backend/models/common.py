from typing import Literal

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    pin: str = Field(min_length=1)
    outlet: str = ""  # required for employees


class Me(BaseModel):
    role: Literal["kasir", "pemilik"]
    nama: str
    outlet: str | None = None
    outlet_nama: str | None = None


class Outlet(BaseModel):
    code: str
    nama: str


class Employee(BaseModel):
    id: str
    nama: str
    aktif: bool


class EmployeeCreate(BaseModel):
    nama: str = Field(min_length=1)
    pin: str = Field(min_length=4, max_length=8, pattern=r"^\d+$")


class EmployeeUpdate(BaseModel):
    nama: str | None = Field(default=None, min_length=1)
    pin: str | None = Field(default=None, min_length=4, max_length=8, pattern=r"^\d+$")
    aktif: bool | None = None


class PriceItem(BaseModel):
    key: str
    label: str
    harga: float


class Settings(BaseModel):
    harga: dict[str, float]
    aturan: dict[str, float]
    labels: dict[str, str]
    produk: list[PriceItem]  # leftover products, in display order (harga = current price)
    today: str


class SettingsUpdate(BaseModel):
    harga: dict[str, float]
    aturan: dict[str, float] | None = None


class PinUpdate(BaseModel):
    pin: str = Field(min_length=4, max_length=8, pattern=r"^\d+$")


class OkResponse(BaseModel):
    ok: bool = True
    message: str = ""


class SyncStatus(BaseModel):
    state: Literal["idle", "running", "ok", "error"] = "idle"
    last_sync_at: str | None = None
    message: str = ""
    rows: int = 0
    spreadsheet_url: str
    tabs: list[str]


class ImportResult(BaseModel):
    found: int
    inserted: int
    skipped: int
    flagged: int


class PeriodTotals(BaseModel):
    label: str
    shifts: int
    omset: float
    pengeluaran: float
    setor: float
    qris: float


class SeriesPoint(BaseModel):
    key: str
    label: str
    omset: float
    pengeluaran: float
    setor: float
    pagi: float
    malam: float


class MinusItem(BaseModel):
    id: str
    outlet: str = "PDW"
    tanggal: str | None
    shift: str
    kasir: str
    jumlah_disetor: float


class ShiftCompare(BaseModel):
    shift: str
    shifts: int
    omset: float
    rata_omset: float
    setor: float


class Dashboard(BaseModel):
    anchor: str
    hari_ini: PeriodTotals
    minggu_ini: PeriodTotals
    bulan_ini: PeriodTotals
    harian: list[SeriesPoint]
    mingguan: list[SeriesPoint]
    bulanan: list[SeriesPoint]
    shift_compare: list[ShiftCompare]
    minus: list[MinusItem]
    flagged: int
    koreksi_pending: int
    total_reports: int
