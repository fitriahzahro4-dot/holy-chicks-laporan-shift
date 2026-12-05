import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Medal, Sparkles } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import { QualityResult, Stars, ratingRefetch } from "@/components/FotoShift";
import { Input } from "@/components/ui/input";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import { outletParam, useOutletFilter, useOutlets } from "@/lib/outlet";
import type { Peringkat, Quality } from "@/lib/types";
import { cn } from "@/lib/utils";

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

export default function Kualitas() {
  const today = useSettings().data?.today ?? "";
  const outlets = useOutlets();
  const [filter] = useOutletFilter();
  const [dari, setDari] = useState("");
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["quality", "list", filter, dari],
    queryFn: () => apiGet<Quality[]>(`/quality?${outletParam(filter)}${dari ? `&dari=${dari}` : ""}`),
    refetchInterval: (query) => ratingRefetch(query.state.data),
  });
  const retry = useMutation({
    mutationFn: (id: string) => apiPost<Quality>(`/quality/${id}/nilai-ulang`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quality"] }),
    onError: (e) => toast.error(errMsg(e)),
  });
  const [bulan, setBulan] = useState("");
  const month = bulan || today.slice(0, 7);
  const rank = useQuery({
    queryKey: ["quality", "peringkat", month, filter],
    queryFn: () => apiGet<Peringkat>(`/quality/peringkat?bulan=${month}&${outletParam(filter)}`),
    enabled: !!month,
  });
  const rankRows = rank.isError ? [] : rank.data?.rows ?? [];
  const rows = q.isError ? [] : q.data ?? [];
  const ok = rows.filter((r) => r.status === "ok");
  const shown = filter === "all" ? outlets : outlets.filter((o) => o.code === filter);

  return (
    <AppShell role="pemilik">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="mr-auto">
            <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight text-slate-900">
              <Sparkles className="size-7 text-amber-600" /> Kualitas shift
            </h1>
            <p className="text-sm text-slate-600">Foto gorengan & kebersihan dari kasir, dinilai AI (bintang 1–5). Default 30 hari terakhir.</p>
          </div>
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            Sejak
            <Input type="date" max={today} value={dari} onChange={(e) => setDari(e.target.value)} className="mt-1 h-10" data-testid="kualitas-dari" />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-3" data-testid="kualitas-summary">
          {shown.map((o) => {
            const mine = ok.filter((r) => r.outlet === o.code);
            const g = avg(mine.map((r) => r.gorengan.bintang));
            const k = avg(mine.map((r) => r.kebersihan.bintang));
            return (
              <div key={o.code} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid={`kualitas-outlet-${o.code.toLowerCase()}`}>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{o.nama}</span>
                  <span className="ml-auto text-xs text-slate-500">{mine.length} shift dinilai</span>
                </div>
                <div className="mt-2 space-y-1 text-sm">
                  <div className="flex items-center gap-2">Gorengan <span className="ml-auto flex items-center gap-1.5"><Stars n={g == null ? null : Math.round(g)} empty="Belum ada" />
                    <span className="w-8 text-right font-mono text-xs">{g?.toFixed(1) ?? "-"}</span></span></div>
                  <div className="flex items-center gap-2">Kebersihan <span className="ml-auto flex items-center gap-1.5"><Stars n={k == null ? null : Math.round(k)} empty="Belum ada" />
                    <span className="w-8 text-right font-mono text-xs">{k?.toFixed(1) ?? "-"}</span></span></div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="peringkat-card">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Medal className="size-5 text-amber-600" /> Peringkat karyawan</h2>
            <span className="text-xs text-slate-500">rata-rata bintang gorengan & kebersihan</span>
            <Input type="month" value={month} max={today.slice(0, 7)} onChange={(e) => setBulan(e.target.value)} className="ml-auto h-9 w-44" data-testid="peringkat-bulan" />
          </div>
          {!rankRows.length ? (
            <p className="text-sm text-slate-500" data-testid="peringkat-empty">{rank.isLoading ? "Memuat…" : "Belum ada shift yang dinilai di bulan ini."}</p>
          ) : (
            <ol className="divide-y divide-slate-100" data-testid="peringkat-list">
              {rankRows.map((r) => (
                <li key={r.kasir} className="flex flex-wrap items-center gap-3 py-2 text-sm" data-testid={`peringkat-row-${r.rank}`}>
                  <span className={cn("grid size-8 place-items-center rounded-full font-mono text-sm font-extrabold",
                    r.rank === 1 ? "bg-amber-400 text-white" : r.rank === 2 ? "bg-slate-300 text-slate-800" : r.rank === 3 ? "bg-orange-300 text-orange-950" : "bg-slate-100 text-slate-600")}>
                    {r.rank}
                  </span>
                  <span className="min-w-28 font-bold text-slate-900" data-testid={`peringkat-nama-${r.rank}`}>{r.kasir}</span>
                  <span className="text-xs text-slate-500">{r.shifts} shift · {r.outlets.join(", ")}</span>
                  <span className="ml-auto flex items-center gap-4">
                    <span className="flex items-center gap-1 text-xs text-slate-600">Gorengan <Stars n={r.gorengan == null ? null : Math.round(r.gorengan)} empty="-" size="size-3.5" />
                      <span className="font-mono">{r.gorengan?.toFixed(1) ?? ""}</span></span>
                    <span className="flex items-center gap-1 text-xs text-slate-600">Kebersihan <Stars n={r.kebersihan == null ? null : Math.round(r.kebersihan)} empty="-" size="size-3.5" />
                      <span className="font-mono">{r.kebersihan?.toFixed(1) ?? ""}</span></span>
                    <span className="w-12 rounded-md bg-amber-50 px-2 py-1 text-center font-mono font-extrabold text-amber-800" data-testid={`peringkat-skor-${r.rank}`}>
                      {r.skor?.toFixed(1) ?? "-"}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>

        {q.isLoading && <p className="text-sm text-slate-500">Memuat…</p>}
        {!q.isLoading && rows.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500" data-testid="kualitas-empty">
            Belum ada foto shift. Kasir mengunggah foto dari halaman laporan shift.
          </p>
        )}
        <div className="grid gap-3 md:grid-cols-2" data-testid="kualitas-list">
          {rows.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <QualityResult q={r} onRetry={() => retry.mutate(r.id)} retrying={retry.isPending} />
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
