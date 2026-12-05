"""Read a shopping receipt photo into expense lines via Google Gemini API."""
import base64
import json
import os
import re

from google import genai
from google.genai import types

SYSTEM = """Kamu membaca foto struk/nota belanja (bisa cetak atau tulisan tangan) untuk warung ayam goreng di Indonesia.
Ambil setiap barang sebagai satu baris dengan HARGA AKHIR baris itu (jumlah x harga satuan) dalam Rupiah, angka bulat tanpa titik.
Diskon/potongan jadi baris sendiri dengan angka negatif. Abaikan baris subtotal, pajak yang sudah termasuk, tunai, kembalian.
Nama barang singkat dan mudah dibaca, huruf kapital di awal (misal "Minyak 2L", "Tepung Bumbu 1kg").
Jika foto bukan struk atau tidak terbaca, kembalikan items kosong.
Balas HANYA JSON: {"toko":"nama toko atau ''","total":85000,"items":[{"nama":"Minyak 2L","jumlah":38000}]}"""


def _num(v) -> float | None:
    if isinstance(v, (int, float)):
        return float(v)
    digits = re.sub(r"[^\d-]", "", str(v or ""))
    return float(digits) if digits not in ("", "-") else None


def parse(text: str) -> dict:
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("AI tidak bisa membaca struk")
    d = json.loads(m.group(0))
    items = []
    for it in d.get("items") or []:
        n = _num(it.get("jumlah"))
        nama = str(it.get("nama") or "").strip()[:60]
        if nama and n:
            items.append({"nama": nama, "jumlah": round(n)})
    return {
        "toko": str(d.get("toko") or "").strip()[:60],
        "total": _num(d.get("total")),
        "items": items[:40],
    }


async def read_receipt(photo_b64: str) -> dict:
    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    raw_b64 = photo_b64.split(",", 1)[1] if "," in photo_b64 else photo_b64
    image_bytes = base64.b64decode(raw_b64)
    response = await client.aio.models.generate_content(
        model="gemini-2.5-flash",
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg"),
            "Baca struk ini.",
        ],
        config=types.GenerateContentConfig(system_instruction=SYSTEM),
    )
    return parse(response.text or "")
