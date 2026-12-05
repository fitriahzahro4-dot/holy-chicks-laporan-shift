import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, Banknote, CalendarDays, ExternalLink, RefreshCw, Sheet, TrendingUp, TriangleAlert, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import AppShell from "@/components/AppShell";
import { TutupPemilik } from "@/components/TutupOutlet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg, rp, rpShort, tgl } from "@/lib/format";
import type { Dashboard as DashboardT, PeriodTotals, SyncStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { outletParam, useOutletFilter } from "@/lib/outlet";

function Kpi({ p, id, tone }: { p?: PeriodTotals; id: string; tone: string }) {
  return (
    <Card className={cn("relative overflow-hidden shadow-sm", tone)} data-testid={`kpi-${id}`}>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600">{p?.label ?? "—"}</span>
          <Badge variant="outline" className="font-mono">{p?.shifts ?? 0} shift</Badge>
        </div>
        <div>
          <div className="text-xs text-slate-500" title="Omset dikurangi nilai sisa shift sekarang">Omset bersih</div>
          <div className="font-mono text-2xl font-bold tracking-tight text-slate-900" data-testid={`kpi-${id}-omset`}>{rp(p?.omset)}</div>
          <div className="text-[11px] text-slate-400">sudah dikurangi sisa shift sekarang</div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div><div className="text-slate-500">Pengeluaran</div><div className="font-mono font-semibold">{rpShort(p?.pengeluaran ?? 0)}</div></div>
          <div><div className="text-slate-500">QRIS</div><div className="font-mono font-semibold">{rpShort(p?.qris ?? 0)}</div></div>
          <div>
            <div className="text-slate-500">Disetor</div>
            <div className={cn("font-mono font-semibold", (p?.setor ?? 0) < 0 ? "text-red-600" : "text-green-700")} data-testid={`kpi-${id}-setor`}>
              {rpShort(p?.setor ?? 0)}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function SyncCard() {
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ["sync"],
    queryFn: () => apiGet<SyncStatus>("/sync/status"),
    refetchInterval: (q) => (q.state.data?.state === "running" ? 2000 : 15000),
  });
  const sync = useMutation({
    mutationFn: () => apiPost<SyncStatus>("/sync"),
    onSuccess: (s) => {
      qc.setQueryData(["sync"], s);
      if (s.state === "ok") toast.success(s.message);
      else toast.error(s.message || "Sinkron gagal");
    },
    onError: (e) => toast.error(errMsg(e, "Sinkron gagal")),
  });
  const s = status.data;
  const tone = s?.state === "error" ? "bg-red-100 text-red-800" : s?.state === "running" ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-800";
  return (
    <Card className="shadow-sm" data-testid="sync-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Sheet className="size-4 text-green-700" /> Google Sheet</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex items-center gap-2">
          <Badge className={tone} data-testid="sync-state">
            {s ? ({ idle: "Belum sinkron", running: "Sedang sinkron", ok: "Tersinkron", error: "Gagal" } as const)[s.state] : "—"}
          </Badge>
          <span className="text-xs text-slate-500" data-testid="sync-last">
            {s?.last_sync_at ? new Date(s.last_sync_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : ""}
          </span>
        </div>
        <p className="text-slate-600" data-testid="sync-message">{s?.message || "Laporan baru & editan otomatis dikirim ke tab rapi."}</p>
        <div className="flex flex-wrap gap-1.5">
          {(s?.tabs ?? ["Laporan Rapi", "Rekap Bulanan"]).map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}
        </div>
        <p className="text-xs text-slate-500">Tab lama (HC PDW dll.) tidak diubah.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => sync.mutate()} disabled={sync.isPending || s?.state === "running"} data-testid="sync-now-button">
            <RefreshCw className={cn(sync.isPending && "animate-spin")} /> Sinkron sekarang
          </Button>
          {s && (
            <a href={s.spreadsheet_url} target="_blank" rel="noreferrer" data-testid="open-sheet-link"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-semibold text-amber-700 hover:underline">
              Buka sheet <ExternalLink className="size-3.5" />
            </a>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

type Mode = "harian" | "mingguan" | "bulanan";

export default function Dashboard() {
  const [mode, setMode] = useState<Mode>("harian");
  const [outlet] = useOutletFilter();
  const d = useQuery({ queryKey: ["dashboard", outlet], queryFn: () => apiGet<DashboardT>(`/dashboard?${outletParam(outlet)}`) });
  const data = d.isError ? undefined : d.data;
  const series = data?.[mode] ?? [];

  return (
    <AppShell role="pemilik">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Ringkasan</h1>
            <p className="text-sm text-slate-600" data-testid="dashboard-anchor">
              {data ? `${outlet === "all" ? "Semua outlet" : outlet} · data sampai ${tgl(data.anchor)} · ${data.total_reports} laporan` : "Memuat data…"}
            </p>
          </div>
          {!!data?.koreksi_pending && (
            <Link to="/pemilik/cek-data" data-testid="koreksi-banner"
              className="ml-auto flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-800 transition-colors hover:bg-blue-100">
              {data.koreksi_pending} permintaan koreksi stok <ArrowRight className="size-4" />
            </Link>
          )}
          {!!data?.flagged && (
            <Link to="/pemilik/cek-data" data-testid="flagged-banner"
              className={cn("flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-800 transition-colors hover:bg-red-100", !data.koreksi_pending && "ml-auto")}>
              <TriangleAlert className="size-4" /> {data.flagged} laporan perlu dicek <ArrowRight className="size-4" />
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Kpi p={data?.hari_ini} id="hari" tone="" />
          <Kpi p={data?.minggu_ini} id="minggu" tone="" />
          <Kpi p={data?.bulan_ini} id="bulan" tone="bg-amber-50/60 ring-amber-200" />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
          <Card className="shadow-sm">
            <CardHeader className="flex flex-row flex-wrap items-center gap-3">
              <CardTitle className="flex items-center gap-2 text-base"><TrendingUp className="size-4 text-amber-600" /> Tren omset bersih</CardTitle>
              <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)} className="ml-auto">
                <TabsList>
                  <TabsTrigger value="harian" data-testid="trend-tab-harian">Harian</TabsTrigger>
                  <TabsTrigger value="mingguan" data-testid="trend-tab-mingguan">Mingguan</TabsTrigger>
                  <TabsTrigger value="bulanan" data-testid="trend-tab-bulanan">Bulanan</TabsTrigger>
                </TabsList>
              </Tabs>
            </CardHeader>
            <CardContent>
              <div className="h-72" data-testid="trend-chart">
                {series.length === 0 ? (
                  <div className="grid h-full place-items-center text-sm text-slate-500">Belum ada data</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={series} margin={{ left: -8, right: 8, top: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                      <YAxis tickFormatter={(v: number) => rpShort(v)} tick={{ fontSize: 11 }} width={56} />
                      <Tooltip formatter={(value: number, name: string) => [rp(value), name]} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="pagi" name="Omset bersih Pagi" stackId="o" fill="#D97706" />
                      <Bar dataKey="malam" name="Omset bersih Malam" stackId="o" fill="#1E293B" radius={[4, 4, 0, 0]} />
                      <Line dataKey="setor" name="Disetor" stroke="#16A34A" strokeWidth={2} dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                )}
              </div>
            </CardContent>
          </Card>
          <div className="space-y-6">
            <Card className="shadow-sm" data-testid="shift-compare">
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="size-4 text-amber-600" /> Pagi vs Malam <span className="text-xs font-normal text-slate-500">(bulan ini)</span></CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {(data?.shift_compare ?? []).map((c) => {
                  const total = (data?.shift_compare ?? []).reduce((a, b) => a + b.omset, 0) || 1;
                  return (
                    <div key={c.shift} data-testid={`shift-compare-${c.shift.toLowerCase()}`}>
                      <div className="flex justify-between text-sm">
                        <span className="font-semibold">{c.shift} <span className="font-normal text-slate-500">· {c.shifts} shift</span></span>
                        <span className="font-mono font-bold">{rp(c.omset)}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className={cn("h-full rounded-full transition-[width] duration-500", c.shift === "Pagi" ? "bg-amber-600" : "bg-slate-800")}
                          style={{ width: `${(c.omset / total) * 100}%` }} />
                      </div>
                      <div className="mt-1 text-xs text-slate-500">Rata-rata {rp(c.rata_omset)} / shift</div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
            <TutupPemilik />
            <SyncCard />
          </div>
        </div>

        <Card className="shadow-sm" data-testid="minus-list">
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Wallet className="size-4 text-red-600" /> Shift dengan setoran minus</CardTitle></CardHeader>
          <CardContent>
            {!data?.minus.length ? (
              <p className="flex items-center gap-2 text-sm text-slate-500"><Banknote className="size-4" /> Tidak ada setoran minus.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {data.minus.map((m) => (
                  <li key={m.id}>
                    <Link to={`/pemilik/laporan/${m.id}`} data-testid={`minus-item-${m.id}`}
                      className="flex items-center justify-between rounded-lg border border-red-100 bg-red-50/60 px-3 py-2 text-sm transition-colors hover:bg-red-50">
                      <span><span className="font-semibold">{tgl(m.tanggal, false)}</span> <span className="text-slate-600">· {m.outlet} · {m.shift} · {m.kasir}</span></span>
                      <span className="font-mono font-bold text-red-700">{rp(m.jumlah_disetor)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
