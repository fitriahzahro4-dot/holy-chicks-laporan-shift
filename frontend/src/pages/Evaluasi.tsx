import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CheckCircle2, Info, Scale, TriangleAlert } from "lucide-react";
import AppShell from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet } from "@/lib/api";
import { num, tgl } from "@/lib/format";
import type { Evaluasi as EvaluasiT } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useOutletFilter } from "@/lib/outlet";

const n = (v: number | null) => (v == null ? "—" : num(v));

function Stat({ label, value, id, tone }: { label: string; value: string; id: string; tone?: string }) {
  return (
    <Card className="shadow-sm" data-testid={`eval-stat-${id}`}>
      <CardContent>
        <div className="text-xs font-bold uppercase tracking-wider text-slate-600">{label}</div>
        <div className={cn("mt-1 font-mono text-2xl font-bold tracking-tight text-slate-900", tone)}>{value}</div>
      </CardContent>
    </Card>
  );
}

export default function Evaluasi() {
  const [dari, setDari] = useState("");
  const [sampai, setSampai] = useState("");
  const [masalah, setMasalah] = useState(false);
  const [outlet] = useOutletFilter();
  const params = useMemo(() => {
    const p = new URLSearchParams();
    if (outlet !== "all") p.set("outlet", outlet);
    if (dari) p.set("dari", dari);
    if (sampai) p.set("sampai", sampai);
    if (masalah) p.set("masalah", "true");
    return p.toString();
  }, [dari, sampai, masalah, outlet]);
  const q = useQuery({ queryKey: ["evaluasi", params], queryFn: () => apiGet<EvaluasiT>(`/evaluasi?${params}`) });
  const data = q.isError ? undefined : q.data;
  const t = data?.totals;

  return (
    <AppShell role="pemilik">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight text-slate-900">
            <Scale className="size-7 text-amber-600" /> Evaluasi stok
          </h1>
          <p className="max-w-2xl text-sm text-slate-600">
            Setiap shift harus menerima persis sisa yang diserahkan shift sebelumnya di outlet yang sama. Baris merah berarti ada selisih ayam, beras, atau sisa produk.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat id="shift" label="Shift" value={t ? String(t.shifts) : "—"} />
          <Stat id="tidak-nyambung" label="Tidak nyambung" value={t ? String(t.tidak_nyambung) : "—"} tone={t?.tidak_nyambung ? "text-red-600" : "text-green-700"} />
          <Stat id="ayam-masuk" label="Ayam masuk" value={t ? `${num(t.ayam_masuk)} ekor` : "—"} />
          <Stat id="ayam-terjual" label="Ayam terpakai" value={t ? `${num(t.ayam_terjual)} ekor` : "—"} />
          <Stat id="beras-terpakai" label="Beras terpakai" value={t ? `${num(t.beras_terpakai)} L` : "—"} />
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[1fr_1fr_auto]" data-testid="eval-filters">
          <div className="space-y-1">
            <Label htmlFor="e-dari" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Dari</Label>
            <Input id="e-dari" type="date" className="h-10" value={dari} onChange={(e) => setDari(e.target.value)} data-testid="eval-filter-dari" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="e-sampai" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Sampai</Label>
            <Input id="e-sampai" type="date" className="h-10" value={sampai} onChange={(e) => setSampai(e.target.value)} data-testid="eval-filter-sampai" />
          </div>
          <label className="col-span-2 flex items-center gap-2 self-end pb-2 text-sm font-medium md:col-span-1">
            <Checkbox checked={masalah} onCheckedChange={(v) => setMasalah(!!v)} data-testid="eval-filter-masalah" /> Hanya yang tidak nyambung
          </label>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <Table data-testid="eval-table">
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead>Shift</TableHead>
                <TableHead className="text-center" colSpan={4}>Ayam (ekor)</TableHead>
                <TableHead className="text-center" colSpan={4}>Beras (liter)</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
              <TableRow className="bg-slate-50 text-xs">
                <TableHead />
                <TableHead className="text-right">Diterima</TableHead>
                <TableHead className="text-right">Masuk</TableHead>
                <TableHead className="text-right">Terpakai</TableHead>
                <TableHead className="text-right">Sisa</TableHead>
                <TableHead className="text-right">Diterima</TableHead>
                <TableHead className="text-right">Masuk</TableHead>
                <TableHead className="text-right">Terpakai</TableHead>
                <TableHead className="text-right">Sisa</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {q.isLoading && <TableRow><TableCell colSpan={10} className="py-8 text-center text-slate-500">Memuat…</TableCell></TableRow>}
              {!q.isLoading && !data?.rows.length && (
                <TableRow><TableCell colSpan={10} className="py-8 text-center text-slate-500" data-testid="eval-empty">Tidak ada data.</TableCell></TableRow>
              )}
              {data?.rows.map((r) => (
                <TableRow key={r.id} className={cn(!r.nyambung && "bg-red-50/60")} data-testid={`eval-row-${r.id}`}>
                  <TableCell className="min-w-44 align-top">
                    <Link to={`/pemilik/laporan/${r.id}`} className="font-semibold text-slate-900 hover:text-amber-700" data-testid={`eval-link-${r.id}`}>
                      <span className="mr-1 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-white">{r.outlet}</span>
                      {tgl(r.tanggal, false)} · {r.shift}
                    </Link>
                    <div className="text-xs text-slate-500">{r.kasir || "Tanpa nama"}{r.source === "import" && " · sheet lama"}</div>
                    {r.tutup.map((t) => (
                      <span key={t} className="mt-1 mr-1 inline-block rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700" data-testid={`eval-tutup-${r.id}`}>
                        Tutup {t}
                      </span>
                    ))}
                  </TableCell>
                  <TableCell className="text-right align-top font-mono">{n(r.ayam_diterima)}</TableCell>
                  <TableCell className={cn("text-right align-top font-mono", (r.ayam_masuk ?? 0) < 0 && "font-bold text-red-600")}>{n(r.ayam_masuk)}</TableCell>
                  <TableCell className="text-right align-top font-mono">{num(r.ayam_terjual)}</TableCell>
                  <TableCell className="text-right align-top font-mono">{num(r.sisa_ayam)}</TableCell>
                  <TableCell className="text-right align-top font-mono">{n(r.beras_diterima)}</TableCell>
                  <TableCell className={cn("text-right align-top font-mono", (r.beras_masuk ?? 0) < 0 && "font-bold text-red-600")}>{n(r.beras_masuk)}</TableCell>
                  <TableCell className="text-right align-top font-mono">{num(r.beras_terpakai)}</TableCell>
                  <TableCell className="text-right align-top font-mono">{num(r.sisa_beras)}</TableCell>
                  <TableCell className="min-w-64 max-w-md align-top whitespace-normal">
                    {r.nyambung ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700"><CheckCircle2 className="size-3.5" /> Nyambung</span>
                    ) : (
                      <ul className="space-y-0.5 text-xs text-red-800">
                        {r.issues.map((x, i) => <li key={i} className="flex gap-1"><TriangleAlert className="mt-0.5 size-3 shrink-0" /> {x}</li>)}
                      </ul>
                    )}
                    {r.notes.map((x, i) => (
                      <div key={i} className="mt-0.5 flex gap-1 text-[11px] text-slate-500"><Info className="mt-0.5 size-3 shrink-0" /> {x}</div>
                    ))}
                    {r.koreksi_status && <Badge variant="outline" className="mt-1">Koreksi {r.koreksi_status}</Badge>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </AppShell>
  );
}
