import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, ArrowRight, Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import { PengajuanMasuk } from "@/components/AjukanPindah";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errMsg, num, tgl } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import { outletParam, useOutletFilter, useOutlets } from "@/lib/outlet";
import type { OkResponse, Transfer, TransferInput } from "@/lib/types";
import { cn } from "@/lib/utils";

const toNum = (s: string) => {
  const v = parseFloat(s.replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : 0;
};

function OutletPick({ id, value, onChange, labels }: { id: string; value: string; onChange: (v: string) => void; labels: Record<string, string> }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-11 w-full" data-testid={id}>
        <SelectValue>{(v) => labels[v as string] ?? "Pilih outlet"}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {Object.entries(labels).map(([k, l]) => (
          <SelectItem key={k} value={k} data-testid={`${id}-${k.toLowerCase()}`}>{l}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default function PindahStok() {
  const settings = useSettings();
  const outlets = useOutlets();
  const labels = Object.fromEntries(outlets.map((o) => [o.code, o.nama]));
  const produk = settings.data?.produk ?? [];
  const PL = Object.fromEntries(produk.map((p) => [p.key, p.label]));
  const [filter] = useOutletFilter();
  const qc = useQueryClient();
  const blank = (): TransferInput => ({
    tanggal: settings.data?.today ?? "", setelah_shift: "Pagi", dari: "PDW", ke: "SDG", ayam: 0, beras: 0, produk: {}, catatan: "",
  });
  const [f, setF] = useState<TransferInput | null>(null);
  const form = f ?? blank();
  const set = (patch: Partial<TransferInput>) => setF({ ...form, ...patch });
  const [confirm, setConfirm] = useState<Transfer | null>(null);

  const list = useQuery({
    queryKey: ["transfers", filter],
    queryFn: () => apiGet<Transfer[]>(`/transfers?${outletParam(filter)}`),
  });
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["transfers"] });
    qc.invalidateQueries({ queryKey: ["evaluasi"] });
    qc.invalidateQueries({ queryKey: ["reports"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const save = useMutation({
    mutationFn: () => apiPost<Transfer>("/transfers", form),
    onSuccess: (t) => {
      toast.success(`Pindah stok ${t.dari} → ${t.ke} dicatat`);
      setF({ ...blank(), tanggal: form.tanggal, setelah_shift: form.setelah_shift });
      invalidate();
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menyimpan")),
  });
  const del = useMutation({
    mutationFn: (id: string) => apiDelete<OkResponse>(`/transfers/${id}`),
    onSuccess: () => {
      toast.success("Pindah stok dihapus");
      setConfirm(null);
      invalidate();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const what = (t: TransferInput) =>
    [t.ayam ? `${num(t.ayam)} ayam` : "", t.beras ? `${num(t.beras)} L beras` : "",
      ...Object.entries(t.produk).map(([k, v]) => `${num(v)} ${PL[k] ?? k}`)].filter(Boolean).join(", ");
  const rows = list.isError ? [] : list.data ?? [];
  const valid = form.tanggal && form.dari !== form.ke && (form.ayam || form.beras || Object.values(form.produk).some(Boolean));

  return (
    <AppShell role="pemilik">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-4">
          <div>
            <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight text-slate-900">
              <ArrowLeftRight className="size-7 text-amber-600" /> Pindah stok
            </h1>
            <p className="text-sm text-slate-600">
              Catat ayam, beras, atau sisa produk yang dipindah antar outlet. Sisa terkunci shift berikutnya di kedua outlet ikut menyesuaikan.
            </p>
          </div>
          <PengajuanMasuk />
          <Card className="shadow-sm" data-testid="transfer-form">
            <CardHeader>
              <CardTitle className="text-base">Catat pindah stok</CardTitle>
              <CardDescription>Berlaku untuk shift setelah waktu yang dipilih.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="t-tanggal" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Tanggal</Label>
                  <Input id="t-tanggal" type="date" className="h-11" value={form.tanggal} data-testid="transfer-tanggal"
                    onChange={(e) => set({ tanggal: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Setelah shift</Label>
                  <div className="grid h-11 grid-cols-2 rounded-lg border border-slate-300 bg-slate-50 p-1" role="radiogroup">
                    {(["Pagi", "Malam"] as const).map((sh) => (
                      <button key={sh} type="button" role="radio" aria-checked={form.setelah_shift === sh} data-testid={`transfer-shift-${sh.toLowerCase()}`}
                        onClick={() => set({ setelah_shift: sh })}
                        className={cn("rounded-md text-sm font-semibold transition-colors",
                          form.setelah_shift === sh ? "bg-amber-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900")}>
                        {sh}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Dari</Label>
                  <OutletPick id="transfer-dari" value={form.dari} onChange={(v) => set({ dari: v })} labels={labels} />
                </div>
                <ArrowRight className="mb-3 size-5 text-slate-400" />
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Ke</Label>
                  <OutletPick id="transfer-ke" value={form.ke} onChange={(v) => set({ ke: v })} labels={labels} />
                </div>
              </div>
              {form.dari === form.ke && <p className="text-xs font-semibold text-red-700">Outlet asal dan tujuan harus berbeda.</p>}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="t-ayam" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Ayam (ekor)</Label>
                  <Input id="t-ayam" inputMode="decimal" placeholder="0" className="h-11 font-mono" data-testid="transfer-ayam"
                    value={form.ayam ? String(form.ayam) : ""} onChange={(e) => set({ ayam: toNum(e.target.value) })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="t-beras" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Beras (liter)</Label>
                  <Input id="t-beras" inputMode="decimal" placeholder="0" className="h-11 font-mono" data-testid="transfer-beras"
                    value={form.beras ? String(form.beras) : ""} onChange={(e) => set({ beras: toNum(e.target.value) })} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Sisa produk</Label>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {produk.map((p) => {
                    const v = form.produk[p.key] ?? 0;
                    const setV = (n: number) => set({ produk: { ...form.produk, [p.key]: Math.max(0, n) } });
                    return (
                      <div key={p.key} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm">
                        <span className="flex-1 font-medium">{p.label}</span>
                        <Button type="button" variant="outline" size="icon-xs" aria-label={`Kurangi ${p.label}`} data-testid={`transfer-${p.key}-minus`} onClick={() => setV(v - 1)}><Minus /></Button>
                        <span className="w-7 text-center font-mono font-bold" data-testid={`transfer-${p.key}-value`}>{num(v)}</span>
                        <Button type="button" variant="outline" size="icon-xs" aria-label={`Tambah ${p.label}`} data-testid={`transfer-${p.key}-plus`} onClick={() => setV(v + 1)}><Plus /></Button>
                      </div>
                    );
                  })}
                </div>
              </div>
              <Textarea placeholder="Catatan (opsional)" value={form.catatan} data-testid="transfer-catatan" onChange={(e) => set({ catatan: e.target.value })} />
              <Button className="h-11 w-full bg-amber-600 font-bold hover:bg-amber-700" disabled={!valid || save.isPending}
                onClick={() => save.mutate()} data-testid="transfer-submit">
                {save.isPending ? "Menyimpan…" : "Simpan pindah stok"}
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-3 lg:pt-16">
          <h2 className="text-lg font-bold text-slate-900">Riwayat pindah stok</h2>
          {list.isLoading && <p className="text-sm text-slate-500">Memuat…</p>}
          {!list.isLoading && rows.length === 0 && <p className="text-sm text-slate-500" data-testid="transfer-empty">Belum ada pindah stok.</p>}
          <ul className="space-y-2" data-testid="transfer-list">
            {rows.map((t) => (
              <li key={t.id} className="animate-rise rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid={`transfer-item-${t.id}`}>
                <div className="flex items-center gap-2 text-sm">
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-xs font-bold text-white">{t.dari}</span>
                  <ArrowRight className="size-4 text-slate-400" />
                  <span className="rounded bg-amber-600 px-1.5 py-0.5 font-mono text-xs font-bold text-white">{t.ke}</span>
                  <span className="text-slate-600">{tgl(t.tanggal, false)} · setelah {t.setelah_shift}</span>
                  <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Hapus" onClick={() => setConfirm(t)} data-testid={`transfer-delete-${t.id}`}>
                    <Trash2 className="text-red-600" />
                  </Button>
                </div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-900">{what(t)}</div>
                {t.catatan && <div className="text-xs text-slate-500">{t.catatan}</div>}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus pindah stok ini?</DialogTitle>
            <DialogDescription>{confirm && `${confirm.dari} → ${confirm.ke}, ${tgl(confirm.tanggal, false)}: ${what(confirm)}. Sisa terkunci shift berikutnya kembali seperti semula.`}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)} data-testid="transfer-delete-cancel">Batal</Button>
            <Button variant="destructive" disabled={del.isPending} onClick={() => confirm && del.mutate(confirm.id)} data-testid="transfer-delete-confirm">Ya, hapus</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
