import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, ArrowRight, Check, Clock, Minus, PackageOpen, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useCloseMutation } from "@/components/TutupOutlet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg, num, tgl } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import { useOutlets } from "@/lib/outlet";
import type { Carry, ShiftName, TransferInput, TransferRequest, TransferRequestInput } from "@/lib/types";
import { cn } from "@/lib/utils";

const toNum = (s: string) => {
  const v = parseFloat(s.replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : 0;
};

export const usePendingTransfers = (enabled = true) =>
  useQuery({
    queryKey: ["transfer-requests", "menunggu"],
    queryFn: () => apiGet<TransferRequest[]>("/transfers/requests?status=menunggu"),
    enabled,
    refetchInterval: enabled ? 60_000 : false,
  });

export function useWhat() {
  const settings = useSettings();
  const PL = Object.fromEntries((settings.data?.produk ?? []).map((p) => [p.key, p.label]));
  return (t: Pick<TransferInput, "ayam" | "beras" | "produk">) =>
    [t.ayam ? `${num(t.ayam)} ayam` : "", t.beras ? `${num(t.beras)} L beras` : "",
      ...Object.entries(t.produk).filter(([, v]) => v).map(([k, v]) => `${num(v)} ${PL[k] ?? k}`)].filter(Boolean).join(", ");
}

const STATUS = {
  menunggu: { label: "Menunggu pemilik", cls: "bg-amber-100 text-amber-800", icon: Clock },
  disetujui: { label: "Disetujui", cls: "bg-green-100 text-green-800", icon: Check },
  ditolak: { label: "Ditolak", cls: "bg-red-100 text-red-800", icon: X },
} as const;

/** Cashier: ask the owner to move leftovers of this outlet to another outlet. */
export function AjukanPindahKasir({ outlet, defaultShift }: { outlet: string; defaultShift: ShiftName }) {
  const settings = useSettings();
  const produk = settings.data?.produk ?? [];
  const outlets = useOutlets().filter((o) => o.code !== outlet);
  const labels = Object.fromEntries(outlets.map((o) => [o.code, o.nama]));
  const what = useWhat();
  const qc = useQueryClient();
  const blank = (sh: ShiftName): TransferRequestInput => ({ setelah_shift: sh, ke: outlets[0]?.code ?? "", ayam: 0, beras: 0, produk: {}, catatan: "" });
  const [f, setF] = useState<TransferRequestInput | null>(null);
  const set = (patch: Partial<TransferRequestInput>) => f && setF({ ...f, ...patch });
  const [tutup, setTutup] = useState(false);
  const close = useCloseMutation();

  const mine = useQuery({ queryKey: ["transfer-requests", "mine"], queryFn: () => apiGet<TransferRequest[]>("/transfers/requests") });
  const sisa = useQuery({
    queryKey: ["transfer-requests", "sisa", f?.setelah_shift],
    queryFn: () => apiGet<Carry | null>(`/transfers/requests/sisa?setelah_shift=${f?.setelah_shift}`),
    enabled: !!f,
  });
  const today = settings.data?.today;
  const s = sisa.data;
  const sisaFresh = s && s.tanggal === today && s.shift === f?.setelah_shift;
  const fillAll = () => {
    if (!s || !f) return;
    setF({ ...f, ayam: Math.max(0, s.sisa_ayam), beras: Math.max(0, s.sisa_beras),
      produk: Object.fromEntries(Object.entries(s.sisa_sekarang).filter(([, v]) => v > 0)) });
  };
  const send = useMutation({
    mutationFn: () => apiPost<TransferRequest>("/transfers/requests", f),
    onSuccess: (r) => {
      toast.success(`Pengajuan pindah ke ${r.ke} dikirim ke pemilik`);
      if (tutup && r.setelah_shift === "Pagi") close.mutate({ outlet, tanggal: "", shift: "Malam", alasan: r.catatan });
      setF(null);
      setTutup(false);
      qc.invalidateQueries({ queryKey: ["transfer-requests"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal mengirim pengajuan")),
  });
  const valid = f && f.ke && (f.ayam || f.beras || Object.values(f.produk).some(Boolean));
  const rows = (mine.isError ? [] : mine.data ?? []).slice(0, 5);

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="kasir-transfer-card">
      <div className="flex items-center gap-2">
        <ArrowLeftRight className="size-4 text-amber-600" />
        <span className="text-sm font-bold text-slate-800">Pindah stok ke outlet lain</span>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setF(blank(defaultShift))} data-testid="kasir-transfer-open">
          Ajukan pindah
        </Button>
      </div>
      <p className="mt-1 text-xs text-slate-500">Misal outlet tutup lebih awal: kirim sisa ke outlet lain, pemilik yang menyetujui.</p>
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100" data-testid="kasir-transfer-list">
          {rows.map((r) => {
            const st = STATUS[r.status];
            return (
              <li key={r.id} className="py-2 text-sm" data-testid={`kasir-transfer-${r.id}`}>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold">{r.dari}</span>
                  <ArrowRight className="size-3.5 text-slate-400" />
                  <span className="font-mono text-xs font-bold">{r.ke}</span>
                  <span className="text-xs text-slate-500">{tgl(r.tanggal, false)} · setelah {r.setelah_shift}</span>
                  <span className={cn("ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", st.cls)}
                    data-testid={`kasir-transfer-status-${r.id}`}>
                    <st.icon className="size-3" /> {st.label}
                  </span>
                </div>
                <div className="font-mono text-xs text-slate-700">{what(r)}</div>
                {r.status === "ditolak" && r.alasan_tolak && <div className="text-xs text-red-700">Alasan: {r.alasan_tolak}</div>}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!f} onOpenChange={(o) => !o && setF(null)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Ajukan pindah stok</DialogTitle>
            <DialogDescription>Dari {outlet} hari ini. Setelah pemilik setuju, sisa shift berikutnya di kedua outlet ikut menyesuaikan.</DialogDescription>
          </DialogHeader>
          {f && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Setelah shift</Label>
                  <div className="grid h-11 grid-cols-2 rounded-lg border border-slate-300 bg-slate-50 p-1" role="radiogroup">
                    {(["Pagi", "Malam"] as const).map((sh) => (
                      <button key={sh} type="button" role="radio" aria-checked={f.setelah_shift === sh} data-testid={`kasir-transfer-shift-${sh.toLowerCase()}`}
                        onClick={() => set({ setelah_shift: sh })}
                        className={cn("rounded-md text-sm font-semibold transition-colors",
                          f.setelah_shift === sh ? "bg-amber-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900")}>
                        {sh}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Kirim ke</Label>
                  <Select value={f.ke} onValueChange={(v) => set({ ke: v as string })}>
                    <SelectTrigger className="h-11 w-full" data-testid="kasir-transfer-ke">
                      <SelectValue>{(v) => labels[v as string] ?? "Pilih outlet"}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {outlets.map((o) => (
                        <SelectItem key={o.code} value={o.code} data-testid={`kasir-transfer-ke-${o.code.toLowerCase()}`}>{o.nama}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50/60 p-3 text-sm" data-testid="kasir-transfer-sisa">
                {sisa.isLoading ? (
                  <span className="text-slate-500">Memuat sisa shift…</span>
                ) : s && sisaFresh ? (
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <div className="text-xs font-semibold uppercase tracking-wider text-amber-800">Sisa shift {s.shift} {outlet}</div>
                      <div className="font-mono text-xs text-slate-800">{what({ ayam: s.sisa_ayam, beras: s.sisa_beras, produk: s.sisa_sekarang }) || "Tidak ada sisa"}</div>
                    </div>
                    <Button size="sm" className="bg-amber-600 font-bold hover:bg-amber-700" onClick={fillAll} data-testid="kasir-transfer-fill-all">
                      <PackageOpen /> Pindahkan semua
                    </Button>
                  </div>
                ) : (
                  <span className="text-slate-600">Laporan shift {f.setelah_shift} hari ini belum ada. Simpan laporan dulu untuk mengisi semua sisa otomatis, atau isi jumlahnya manual.</span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="kt-ayam" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Ayam (ekor)</Label>
                  <Input id="kt-ayam" inputMode="decimal" placeholder="0" className="h-11 font-mono" data-testid="kasir-transfer-ayam"
                    value={f.ayam ? String(f.ayam) : ""} onChange={(e) => set({ ayam: toNum(e.target.value) })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="kt-beras" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Beras (liter)</Label>
                  <Input id="kt-beras" inputMode="decimal" placeholder="0" className="h-11 font-mono" data-testid="kasir-transfer-beras"
                    value={f.beras ? String(f.beras) : ""} onChange={(e) => set({ beras: toNum(e.target.value) })} />
                </div>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {produk.map((p) => {
                  const v = f.produk[p.key] ?? 0;
                  const setV = (n: number) => set({ produk: { ...f.produk, [p.key]: Math.max(0, n) } });
                  return (
                    <div key={p.key} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm">
                      <span className="flex-1 font-medium">{p.label}</span>
                      <Button type="button" variant="outline" size="icon-xs" aria-label={`Kurangi ${p.label}`} data-testid={`kasir-transfer-${p.key}-minus`} onClick={() => setV(v - 1)}><Minus /></Button>
                      <span className="w-7 text-center font-mono font-bold" data-testid={`kasir-transfer-${p.key}-value`}>{num(v)}</span>
                      <Button type="button" variant="outline" size="icon-xs" aria-label={`Tambah ${p.label}`} data-testid={`kasir-transfer-${p.key}-plus`} onClick={() => setV(v + 1)}><Plus /></Button>
                    </div>
                  );
                })}
              </div>
              {f.setelah_shift === "Pagi" && (
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium" data-testid="kasir-transfer-tutup">
                  <Checkbox checked={tutup} onCheckedChange={(v) => setTutup(!!v)} data-testid="kasir-transfer-tutup-check" />
                  {outlet} tutup malam ini (laporan malam tidak diperlukan)
                </label>
              )}
              <Textarea placeholder="Alasan / catatan (misal: SDG tutup malam ini)" value={f.catatan} data-testid="kasir-transfer-catatan"
                onChange={(e) => set({ catatan: e.target.value })} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setF(null)} data-testid="kasir-transfer-cancel">Batal</Button>
            <Button className="bg-amber-600 font-bold hover:bg-amber-700" disabled={!valid || send.isPending} onClick={() => send.mutate()} data-testid="kasir-transfer-submit">
              {send.isPending ? "Mengirim…" : "Kirim ke pemilik"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Owner: pending cashier requests with approve / reject. */
export function PengajuanMasuk() {
  const pending = usePendingTransfers();
  const what = useWhat();
  const qc = useQueryClient();
  const [tolak, setTolak] = useState<TransferRequest | null>(null);
  const [alasan, setAlasan] = useState("");
  const done = (msg: string) => {
    toast.success(msg);
    ["transfer-requests", "transfers", "evaluasi", "reports", "dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  };
  const approve = useMutation({
    mutationFn: (id: string) => apiPost<TransferRequest>(`/transfers/requests/${id}/setujui`, {}),
    onSuccess: (r) => done(`Disetujui: ${r.dari} → ${r.ke} dicatat`),
    onError: (e) => toast.error(errMsg(e)),
  });
  const reject = useMutation({
    mutationFn: () => apiPost<TransferRequest>(`/transfers/requests/${tolak?.id}/tolak`, { alasan }),
    onSuccess: () => {
      setTolak(null);
      setAlasan("");
      done("Pengajuan ditolak");
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const rows = pending.isError ? [] : pending.data ?? [];
  if (!rows.length) return null;

  return (
    <div className="rounded-xl border-2 border-amber-300 bg-amber-50/70 p-4 shadow-sm" data-testid="owner-transfer-requests">
      <div className="mb-2 flex items-center gap-2 text-sm font-bold text-amber-900">
        <Clock className="size-4" /> Pengajuan dari kasir ({rows.length})
      </div>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="animate-rise rounded-lg border border-amber-200 bg-white p-3" data-testid={`owner-request-${r.id}`}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-xs font-bold text-white">{r.dari}</span>
              <ArrowRight className="size-4 text-slate-400" />
              <span className="rounded bg-amber-600 px-1.5 py-0.5 font-mono text-xs font-bold text-white">{r.ke}</span>
              <span className="text-slate-600">{tgl(r.tanggal, false)} · setelah {r.setelah_shift} · {r.diajukan_oleh}</span>
            </div>
            <div className="mt-1 font-mono text-sm font-semibold text-slate-900">{what(r)}</div>
            {r.catatan && <div className="text-xs text-slate-500">{r.catatan}</div>}
            <div className="mt-2 flex gap-2">
              <Button size="sm" className="bg-green-600 font-bold hover:bg-green-700" disabled={approve.isPending}
                onClick={() => approve.mutate(r.id)} data-testid={`owner-request-approve-${r.id}`}>
                <Check /> Setujui
              </Button>
              <Button size="sm" variant="outline" className="text-red-700" onClick={() => setTolak(r)} data-testid={`owner-request-reject-${r.id}`}>
                <X /> Tolak
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={!!tolak} onOpenChange={(o) => !o && setTolak(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tolak pengajuan?</DialogTitle>
            <DialogDescription>{tolak && `${tolak.dari} → ${tolak.ke}: ${what(tolak)}. Stok tidak berubah.`}</DialogDescription>
          </DialogHeader>
          <Textarea placeholder="Alasan (opsional, terlihat oleh kasir)" value={alasan} onChange={(e) => setAlasan(e.target.value)} data-testid="owner-reject-reason" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setTolak(null)} data-testid="owner-reject-cancel">Batal</Button>
            <Button variant="destructive" disabled={reject.isPending} onClick={() => reject.mutate()} data-testid="owner-reject-confirm">Tolak</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
