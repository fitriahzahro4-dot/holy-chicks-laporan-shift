"""Read a shopping receipt photo into expense lines via Gemini on the Emergent LLM key."""

import json
import os
import re
import uuid

from emergentintegrations.llm.chat import ImageContent, LlmChat, StreamDone, TextDelta, UserMessage

from lib.ai_quality import MODEL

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
    return {"toko": str(d.get("toko") or "").strip()[:60], "total": _num(d.get("total")), "items": items[:40]}


async def read_receipt(photo_b64: str) -> dict:
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"struk-{uuid.uuid4()}", system_message=SYSTEM).with_model(*MODEL)
    text = ""
    async for ev in chat.stream_message(UserMessage(text="Baca struk ini.", file_contents=[ImageContent(image_base64=photo_b64)])):
        if isinstance(ev, TextDelta):
            text += ev.content
        elif isinstance(ev, StreamDone):
            break
    return parse(text)
