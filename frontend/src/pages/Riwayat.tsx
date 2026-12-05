import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import ReportDetail from "@/components/ReportDetail";
import { ShiftSelect } from "@/components/ReportForm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiDelete, apiGet } from "@/lib/api";
import { errMsg, rp, tgl } from "@/lib/format";
import type { OkResponse, Report } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useOutletFilter } from "@/lib/outlet";

export default function Riwayat() {
  const [dari, setDari] = useState("");
  const [sampai, setSampai] = useState("");
  const [kasir, setKasir] = useState("");
  const [shift, setShift] = useState("all");
  const [cek, setCek] = useState(false);
  const [open, setOpen] = useState<Report | null>(null);
  const [confirm, setConfirm] = useState<Report | null>(null);
  const qc = useQueryClient();
  const [outlet] = useOutletFilter();

  const params = useMemo(() => {
    const p = new URLSearchParams();
    if (outlet !== "all") p.set("outlet", outlet);
    if (dari) p.set("dari", dari);
    if (sampai) p.set("sampai", sampai);
    if (kasir.trim()) p.set("kasir", kasir.trim());
    if (shift !== "all") p.set("shift", shift);
    if (cek) p.set("cek", "true");
    return p.toString();
  }, [dari, sampai, kasir, shift, cek, outlet]);

  const list = useQuery({ queryKey: ["reports", "list", params], queryFn: () => apiGet<Report[]>(`/reports?${params}`) });
  const rows = list.isError ? [] : list.data ?? [];
  const tot = rows.reduce(
    (a, r) => ({ o: a.o + r.ringkasan.penjualan_bersih, p: a.p + r.ringkasan.total_pengeluaran, s: a.s + r.ringkasan.jumlah_disetor }),
    { o: 0, p: 0, s: 0 },
  );

  const del = useMutation({
    mutationFn: (id: string) => apiDelete<OkResponse>(`/reports/${id}`),
    onSuccess: () => {
      toast.success("Laporan dihapus");
      setConfirm(null);
      setOpen(null);
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menghapus")),
  });

  return (
    <AppShell role="pemilik">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Riwayat laporan</h1>
          <p className="text-sm text-slate-600">Klik baris untuk melihat detail, edit, atau hapus.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[1fr_1fr_1.3fr_1fr_auto]" data-testid="riwayat-filters">
          <div className="space-y-1">
            <Label htmlFor="dari" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Dari</Label>
            <Input id="dari" type="date" className="h-10" value={dari} onChange={(e) => setDari(e.target.value)} data-testid="filter-dari" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sampai" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Sampai</Label>
            <Input id="sampai" type="date" className="h-10" value={sampai} onChange={(e) => setSampai(e.target.value)} data-testid="filter-sampai" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="kasir" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Kasir</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input id="kasir" className="h-10 pl-9" placeholder="Cari nama" value={kasir} onChange={(e) => setKasir(e.target.value)} data-testid="filter-kasir" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Shift</Label>
            <ShiftSelect value={shift} onChange={setShift} />
          </div>
          <label className="col-span-2 flex items-center gap-2 self-end pb-2 text-sm font-medium md:col-span-1">
            <Checkbox checked={cek} onCheckedChange={(v) => setCek(!!v)} data-testid="filter-cek" /> Perlu dicek saja
          </label>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <Table data-testid="riwayat-table">
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead>Outlet</TableHead>
                <TableHead>Tanggal</TableHead>
                <TableHead>Shift</TableHead>
                <TableHead>Kasir</TableHead>
                <TableHead className="text-right" title="Omset dikurangi nilai sisa shift sekarang">Omset bersih</TableHead>
                <TableHead className="text-right">Pengeluaran</TableHead>
                <TableHead className="text-right">QRIS</TableHead>
                <TableHead className="text-right">Disetor</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isLoading && <TableRow><TableCell colSpan={9} className="py-8 text-center text-slate-500">Memuat…</TableCell></TableRow>}
              {!list.isLoading && rows.length === 0 && (
                <TableRow><TableCell colSpan={9} className="py-8 text-center text-slate-500" data-testid="riwayat-empty">Tidak ada laporan.</TableCell></TableRow>
              )}
              {rows.map((r) => {
                const flagged = r.flags.length > 0 && !r.resolved;
                return (
                  <TableRow key={r.id} className="cursor-pointer hover:bg-amber-50/50" onClick={() => setOpen(r)} data-testid={`riwayat-row-${r.id}`}>
                    <TableCell className="font-mono text-xs font-bold text-slate-700">{r.outlet}</TableCell>
                    <TableCell className="font-medium">{tgl(r.tanggal)}</TableCell>
                    <TableCell><Badge variant={r.shift === "Pagi" ? "secondary" : "outline"}>{r.shift}</Badge></TableCell>
                    <TableCell>{r.kasir || "—"}</TableCell>
                    <TableCell className="text-right font-mono" data-testid={`riwayat-omset-${r.id}`}>{rp(r.ringkasan.penjualan_bersih)}</TableCell>
                    <TableCell className="text-right font-mono">{rp(r.ringkasan.total_pengeluaran)}</TableCell>
                    <TableCell className="text-right font-mono">{rp(r.ringkasan.qris)}</TableCell>
                    <TableCell className={cn("text-right font-mono font-bold", r.ringkasan.jumlah_disetor < 0 ? "text-red-600" : "text-green-700")}>
                      {rp(r.ringkasan.jumlah_disetor)}
                    </TableCell>
                    <TableCell>
                      {flagged ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700"><TriangleAlert className="size-3.5" /> Cek</span>
                      ) : <span className="text-xs text-slate-500">OK</span>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            {rows.length > 0 && (
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={4} className="font-semibold" data-testid="riwayat-count">{rows.length} laporan</TableCell>
                  <TableCell className="text-right font-mono font-bold" data-testid="riwayat-total-omset">{rp(tot.o)}</TableCell>
                  <TableCell className="text-right font-mono font-bold">{rp(tot.p)}</TableCell>
                  <TableCell />
                  <TableCell className="text-right font-mono font-bold">{rp(tot.s)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </div>
      </div>

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>Detail laporan</DialogTitle></DialogHeader>
          {open && <ReportDetail r={open} editable onDelete={() => setConfirm(open)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus laporan ini?</DialogTitle>
            <DialogDescription>
              {confirm && `${confirm.outlet} · ${tgl(confirm.tanggal)} · ${confirm.shift} · ${confirm.kasir}. Laporan disembunyikan dari aplikasi dan tab Laporan Rapi. Tab lama tidak berubah.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)} data-testid="confirm-delete-cancel">Batal</Button>
            <Button variant="destructive" disabled={del.isPending} onClick={() => confirm && del.mutate(confirm.id)} data-testid="confirm-delete-button">
              Ya, hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
