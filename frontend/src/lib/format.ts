import { ApiError } from "@/lib/api";

const ID = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

export const rp = (n: number | null | undefined) => {
  const v = Math.round(n ?? 0);
  return (v < 0 ? "-Rp " : "Rp ") + ID.format(Math.abs(v));
};

export const rpShort = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  if (a >= 1_000) return `${Math.round(n / 1_000)} rb`;
  return String(Math.round(n));
};

export const num = (n: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(n);

const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export const tgl = (iso: string | null | undefined, withDay = true) => {
  if (!iso) return "Tanpa tanggal";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${withDay ? DAYS[dt.getUTCDay()] + ", " : ""}${d} ${MONTHS[m - 1]} ${y}`;
};

export const errMsg = (e: unknown, fallback = "Terjadi kesalahan") => {
  if (e instanceof ApiError) {
    const b = e.body as { detail?: unknown } | null;
    if (typeof b?.detail === "string") return b.detail;
    if (Array.isArray(b?.detail)) return "Isian belum lengkap atau tidak valid";
  }
  return fallback;
};
