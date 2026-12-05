"""AI rating of shift photos (fried food quality + cleanliness) via Google Gemini API."""
import base64
import json
import os
import re

from google import genai
from google.genai import types

MODEL = "gemini-2.5-flash"

SYSTEM = """Kamu penilai kualitas outlet ayam goreng "Holy Chicks". Kamu menerima foto dari kasir di akhir shift. Nilai dua hal dengan bintang 1-5: - gorengan: kematangan merata, warna keemasan, kerenyahan tampak, tidak gosong, tidak terlalu berminyak, penyajian/penataan. - kebersihan: meja, etalase, wajan/area goreng, lantai, kerapian alat dan tempat sampah. Jika foto tidak memperlihatkan salah satu hal itu, isi bintang null dan catatan "Tidak terlihat di foto". 5 = sangat baik, 4 = baik, 3 = cukup, 2 = kurang, 1 = buruk. Jujur dan konkret, sebut apa yang terlihat. Balas HANYA JSON tanpa teks lain, format: {"gorengan":{"bintang":4,"catatan":"..."},"kebersihan":{"bintang":3,"catatan":"..."},"keseluruhan":4,"catatan":"saran singkat 1 kalimat"} Catatan maksimal 20 kata, bahasa Indonesia sehari-hari."""


def _stars(v) -> int | None:
    try:
        n = round(float(v))
    except (TypeError, ValueError):
        return None
    return min(5, max(1, n))


def parse(text: str) -> dict:
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("AI tidak mengembalikan penilaian")
    d = json.loads(m.group(0))
    out = {
        k: {
            "bintang": _stars((d.get(k) or {}).get("bintang")),
            "catatan": str((d.get(k) or {}).get("catatan") or "")[:200],
        }
        for k in ("gorengan", "kebersihan")
    }
    vals = [x["bintang"] for x in out.values() if x["bintang"]]
    out["keseluruhan"] = _stars(d.get("keseluruhan")) or (
        round(sum(vals) / len(vals)) if vals else None
    )
    out["catatan"] = str(d.get("catatan") or "")[:240]
    return out


async def rate_photos(photos_b64: list[str]) -> dict:
    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    contents: list = []
    for photo_b64 in photos_b64:
        raw_b64 = photo_b64.split(",", 1)[1] if "," in photo_b64 else photo_b64
        image_bytes = base64.b64decode(raw_b64)
        contents.append(
            types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg")
        )
    contents.append(f"Ini {len(photos_b64)} foto shift. Beri penilaian JSON.")
    response = await client.aio.models.generate_content(
        model=MODEL,
        contents=contents,
        config=types.GenerateContentConfig(system_instruction=SYSTEM),
    )
    return parse(response.text or "")
