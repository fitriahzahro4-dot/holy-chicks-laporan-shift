from typing import Literal

from pydantic import BaseModel, Field


class QualityUpload(BaseModel):
    shift: Literal["Pagi", "Malam"]
    photos: list[str] = Field(min_length=1, max_length=6)  # base64 JPEG (data URL prefix allowed)
    # Owner only: which outlet/date the photos belong to (kasir: forced to session outlet + today)
    outlet: str = ""
    tanggal: str = ""


class Aspect(BaseModel):
    bintang: int | None = None  # 1-5, None when the photos don't show it
    catatan: str = ""


class Quality(BaseModel):
    id: str
    outlet: str
    tanggal: str
    shift: Literal["Pagi", "Malam"]
    kasir: str
    photo_ids: list[str]
    status: Literal["menilai", "ok", "gagal"]
    keseluruhan: int | None = None
    gorengan: Aspect = Field(default_factory=Aspect)
    kebersihan: Aspect = Field(default_factory=Aspect)
    catatan: str = ""
    error: str = ""
    created_at: str


class PeringkatRow(BaseModel):
    rank: int
    kasir: str
    shifts: int
    outlets: list[str]
    gorengan: float | None
    kebersihan: float | None
    skor: float | None  # average of the two aspect averages


class Peringkat(BaseModel):
    bulan: str
    rows: list[PeringkatRow]


class StrukUpload(BaseModel):
    photo: str  # base64 JPEG/PNG/WEBP
    outlet: str = ""  # owner only; kasir = session outlet


class StrukItem(BaseModel):
    nama: str
    jumlah: float


class Struk(BaseModel):
    id: str  # same as the stored photo id -> /api/quality/photo/{id}
    toko: str = ""
    total: float | None = None
    items: list[StrukItem]
    created_at: str
