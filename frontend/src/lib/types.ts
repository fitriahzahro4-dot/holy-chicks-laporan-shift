// Hand-written mirrors of backend/models/*.py — keep in sync with the Pydantic models.

export type ShiftName = "Pagi" | "Malam";
export type Role = "kasir" | "pemilik";

export interface Expense {
  nama: string;
  jumlah: number;
  struk_id?: string | null;
  ai_nama?: string | null;
  ai_jumlah?: number | null;
  dicek?: boolean;
  dicek_oleh?: string;
  dicek_at?: string | null;
}

export interface CorrectionRequest {
  sisa_ayam: number;
  sisa_beras: number;
  sisa_sebelumnya: Record<string, number>;
  alasan: string;
}

export interface Correction extends CorrectionRequest {
  status: "menunggu" | "disetujui" | "ditolak";
  diajukan_oleh: string;
  diajukan_at: string;
  diputuskan_at: string | null;
}

export interface TransferSummary {
  id: string;
  arah: "masuk" | "keluar";
  outlet_lain: string;
  ayam: number;
  beras: number;
  produk: Record<string, number>;
}

export interface TransferInput {
  tanggal: string;
  setelah_shift: ShiftName;
  dari: string;
  ke: string;
  ayam: number;
  beras: number;
  produk: Record<string, number>;
  catatan: string;
}

export interface Transfer extends TransferInput {
  id: string;
  created_at: string;
}

export interface TransferRequestInput {
  setelah_shift: ShiftName;
  ke: string;
  ayam: number;
  beras: number;
  produk: Record<string, number>;
  catatan: string;
}

export interface TransferRequest extends TransferInput {
  id: string;
  status: "menunggu" | "disetujui" | "ditolak";
  diajukan_oleh: string;
  created_at: string;
  transfer_id: string | null;
  alasan_tolak: string;
  diputus_oleh: string;
}

export interface ClosureInput {
  outlet: string;
  tanggal: string;
  shift: ShiftName;
  alasan: string;
}

export interface Closure extends ClosureInput {
  id: string;
  created_by: string;
  created_role: string;
  created_at: string;
}

export interface Carry {
  from_id: string;
  tanggal: string | null;
  shift: string;
  kasir: string;
  sisa_ayam: number;
  sisa_beras: number;
  sisa_sekarang: Record<string, number>;
  transfers: TransferSummary[];
  qris_jam: string;
  qris: number;
}

export interface CarryResponse {
  carry: Carry | null;
  expected: boolean;
}

export interface Outlet {
  code: string;
  nama: string;
}

export interface Employee {
  id: string;
  nama: string;
  aktif: boolean;
}

export interface ReportInput {
  outlet: string;
  tanggal: string | null;
  shift: ShiftName;
  kasir: string;
  sisa_dari: string;
  stok_ayam: number[];
  stok_beras: number;
  sisa_ayam: number;
  sisa_beras: number;
  sisa_sebelumnya: Record<string, number>;
  sisa_sekarang: Record<string, number>;
  uang_kas_qty: number;
  sambal4_qty: number;
  kulit_extra_qty: number;
  nasi_porsi_manual: number | null;
  ayam_terjual_manual?: number | null;
  qris: number;
  qris_jam: string;
  pengeluaran: Expense[];
  catatan: string;
  koreksi_usulan?: CorrectionRequest | null;
}

export interface RincianItem {
  key: string;
  label: string;
  nilai: number;
  rumus: string;
}

export interface Summary {
  total_stok_ayam: number;
  ayam_terjual: number;
  nasi_porsi: number;
  omset: number;
  sisa_sekarang_nilai: number;
  qris: number;
  total_pengeluaran: number;
  total_potongan: number;
  jumlah_disetor: number;
  setor_plus_qris: number;
  penjualan_bersih: number;
  bagian: number;
  selisih_bagian: number;
  terjual: Record<string, number>;
  rincian: RincianItem[];
}

export interface Report extends ReportInput {
  id: string;
  tanggal_asli: string;
  harga: Record<string, number>;
  source: "import" | "app";
  sheet_row: number | null;
  sheet_omset: number | null;
  sheet_setor: number | null;
  flags: string[];
  resolved: boolean;
  carry: Carry | null;
  koreksi: Correction | null;
  created_at: string;
  updated_at: string;
  ringkasan: Summary;
}

export interface Me {
  role: Role;
  nama: string;
  outlet: string | null;
  outlet_nama: string | null;
}

export interface PriceItem {
  key: string;
  label: string;
  harga: number;
}

export interface Settings {
  harga: Record<string, number>;
  aturan: Record<string, number>;
  labels: Record<string, string>;
  produk: PriceItem[];
  today: string;
}

export interface OkResponse {
  ok: boolean;
  message: string;
}

export interface SyncStatus {
  state: "idle" | "running" | "ok" | "error";
  last_sync_at: string | null;
  message: string;
  rows: number;
  spreadsheet_url: string;
  tabs: string[];
}

export interface ImportResult {
  found: number;
  inserted: number;
  skipped: number;
  flagged: number;
}

export interface PeriodTotals {
  label: string;
  shifts: number;
  omset: number;
  pengeluaran: number;
  setor: number;
  qris: number;
}

export interface SeriesPoint {
  key: string;
  label: string;
  omset: number;
  pengeluaran: number;
  setor: number;
  pagi: number;
  malam: number;
}

export interface MinusItem {
  id: string;
  outlet: string;
  tanggal: string | null;
  shift: string;
  kasir: string;
  jumlah_disetor: number;
}

export interface ShiftCompare {
  shift: string;
  shifts: number;
  omset: number;
  rata_omset: number;
  setor: number;
}

export interface Dashboard {
  anchor: string;
  hari_ini: PeriodTotals;
  minggu_ini: PeriodTotals;
  bulan_ini: PeriodTotals;
  harian: SeriesPoint[];
  mingguan: SeriesPoint[];
  bulanan: SeriesPoint[];
  shift_compare: ShiftCompare[];
  minus: MinusItem[];
  flagged: number;
  koreksi_pending: number;
  total_reports: number;
}

export interface ProdukSelisih {
  key: string;
  label: string;
  diserahkan: number;
  diterima: number;
}

export interface EvalRow {
  id: string;
  outlet: string;
  tanggal: string | null;
  shift: string;
  kasir: string;
  source: string;
  prev_label: string | null;
  ayam_diterima: number | null;
  stok_ayam: number;
  ayam_masuk: number | null;
  ayam_terjual: number;
  sisa_ayam: number;
  beras_diterima: number | null;
  stok_beras: number;
  beras_masuk: number | null;
  beras_terpakai: number;
  sisa_beras: number;
  produk_selisih: ProdukSelisih[];
  issues: string[];
  notes: string[];
  nyambung: boolean;
  koreksi_status: string | null;
  tutup: string[];
}

export interface EvalTotals {
  shifts: number;
  tidak_nyambung: number;
  ayam_masuk: number;
  ayam_terjual: number;
  beras_masuk: number;
  beras_terpakai: number;
}

export interface Evaluasi {
  rows: EvalRow[];
  totals: EvalTotals;
}

export interface QualityUpload {
  shift: ShiftName;
  photos: string[];
  outlet: string;
  tanggal: string;
}

export interface QualityAspect {
  bintang: number | null;
  catatan: string;
}

export interface Quality {
  id: string;
  outlet: string;
  tanggal: string;
  shift: ShiftName;
  kasir: string;
  photo_ids: string[];
  status: "menilai" | "ok" | "gagal";
  keseluruhan: number | null;
  gorengan: QualityAspect;
  kebersihan: QualityAspect;
  catatan: string;
  error: string;
  created_at: string;
}

export interface PeringkatRow {
  rank: number;
  kasir: string;
  shifts: number;
  outlets: string[];
  gorengan: number | null;
  kebersihan: number | null;
  skor: number | null;
}

export interface Peringkat {
  bulan: string;
  rows: PeringkatRow[];
}

export interface StrukUpload {
  photo: string;
  outlet: string;
}

export interface StrukItem {
  nama: string;
  jumlah: number;
}

export interface Struk {
  id: string;
  toko: string;
  total: number | null;
  items: StrukItem[];
  created_at: string;
}

export interface DraftInput {
  report: ReportInput;
  applied_beras: number;
}

export interface Draft extends DraftInput {
  updated_at: string;
}

export interface CekItemInput {
  index: number;
  dicek: boolean;
}

export interface CekStrukInfo {
  id: string;
  toko: string;
  total: number | null;
}

export interface CekStrukReport {
  id: string;
  outlet: string;
  tanggal: string | null;
  shift: string;
  kasir: string;
  source: string;
  pengeluaran: Expense[];
  total: number;
  dicek: number;
  struk: CekStrukInfo[];
}

export interface CekStrukList {
  reports: CekStrukReport[];
  item_total: number;
  item_dicek: number;
}
