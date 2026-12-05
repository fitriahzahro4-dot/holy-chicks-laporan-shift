import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import { edited } from "@/components/ScanStruk";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg, rp, tgl } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import { outletParam, useOutletFilter } from "@/lib/outlet";
import type { CekItemInput, CekStrukList, CekStrukReport, Expense } from "@/lib/types";
import { cn } from "@/lib/utils";

type Row = { e: Expense; i: number };

function Seg<T extends string>({ value, onChange, options, testid }: { value: T; onChange: (v: T) => void; options: [T, string][]; testid: string }) {
  return (
    <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5" role="radiogroup">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} data-testid={`${testid}-${v}`}
          className={cn("rounded-md px-3 py-1.5 text-xs font-semibold transition-colors", value === v ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900")}>
          {l}
        </button>
      ))}
    </div>
  );
}

function ReportCard({ r, onTick, busy, onPhoto }: { r: CekStrukReport; onTick: (b: CekItemInput[]) => void; busy: boolean; onPhoto: (id: string) => void }) {
  const rows: Row[] = r.pengeluaran.map((e, i) => ({ e, i }));
  const groups: { id: string | null; rows: Row[] }[] = [];
  for (const row of rows) {
    const id = row.e.struk_id || null;
    const g = groups.find((x) => x.id === id);
    if (g) g.rows.push(row);
    else groups.push({ id, rows: [row] });
  }
  const all = r.dicek === r.pengeluaran.length;

  return (
    <div className={cn("rounded-xl border bg-white p-4 shadow-sm transition-colors", all ? "border-green-300" : "border-slate-200")} data-testid={`cek-report-${r.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">{r.outlet}</span>
        <span className="font-semibold text-slate-900">{tgl(r.tanggal, false)} · {r.shift}</span>
        <span className="text-xs text-slate-500">{r.kasir}{r.source === "import" && " · sheet lama"}</span>
        <span className={cn("ml-auto rounded-full px-2 py-0.5 font-mono text-xs font-bold", all ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800")}
          data-testid={`cek-progress-${r.id}`}>
          {r.dicek}/{r.pengeluaran.length} dicek
        </span>
        <Button size="xs" variant="outline" disabled={busy} data-testid={`cek-all-${r.id}`}
          onClick={() => onTick(rows.map(({ i }) => ({ index: i, dicek: !all })))}>
          <CheckCheck /> {all ? "Batal semua" : "Centang semua"}
        </Button>
      </div>

      <div className="mt-3 space-y-3">
        {groups.map((g) => {
          const info = r.struk.find((s) => s.id === g.id);
          const sum = g.rows.reduce((a, { e }) => a + e.jumlah, 0);
          const diff = info?.total != null ? sum - info.total : 0;
          return (
            <div key={g.id ?? "manual"} className="rounded-lg border border-slate-100 bg-slate-50/60 p-2.5">
              <div className="mb-1.5 flex items-center gap-2 text-xs">
                {g.id ? (
                  <>
                    <button type="button" onClick={() => onPhoto(g.id!)} className="shrink-0" data-testid={`cek-photo-${g.id}`}>
                      <img src={`/api/quality/photo/${g.id}`} alt="Struk" loading="lazy" className="size-12 rounded-md object-cover ring-1 ring-slate-200 transition-transform hover:scale-105" />
                    </button>
                    <div>
                      <div className="flex items-center gap-1 font-bold text-slate-800"><ReceiptText className="size-3.5 text-amber-600" /> {info?.toko || "Struk"}</div>
                      <div className="text-slate-600">
                        Total struk {info?.total != null ? rp(info.total) : "—"} · dimasukkan {rp(sum)}
                        {info?.total != null && Math.abs(diff) > 1 && (
                          <span className="ml-1 font-bold text-red-700" data-testid={`cek-diff-${g.id}`}>(selisih {diff > 0 ? "+" : "−"}{rp(Math.abs(diff))})</span>
                        )}
                        {info?.total != null && Math.abs(diff) <= 1 && <span className="ml-1 font-bold text-green-700">(cocok)</span>}
                      </div>
                    </div>
                  </>
                ) : (
                  <span className="font-bold text-slate-600">Tanpa struk (diisi manual)</span>
                )}
              </div>
              <ul className="divide-y divide-slate-100 rounded-md bg-white">
                {g.rows.map(({ e, i }) => (
                  <li key={i} className={cn("flex items-center gap-3 px-2.5 py-2 text-sm", e.dicek && "bg-green-50/60")}>
                    <Checkbox checked={!!e.dicek} disabled={busy} aria-label={`Cek ${e.nama}`} data-testid={`cek-item-${r.id}-${i}`}
                      onCheckedChange={(v) => onTick([{ index: i, dicek: !!v }])} />
                    <div className="min-w-0 flex-1">
                      <div className={cn("font-medium text-slate-900", e.dicek && "text-slate-500")}>{e.nama}</div>
                      {edited(e) && (
                        <div className="text-[11px] font-semibold text-sky-700" data-testid={`cek-edited-${r.id}-${i}`}>
                          diubah kasir · AI baca: {e.ai_nama} {rp(e.ai_jumlah ?? 0)}
                        </div>
                      )}
                      {e.dicek && e.dicek_oleh && <div className="text-[11px] text-green-700">dicek {e.dicek_oleh}</div>}
                    </div>
                    <span className="font-mono font-semibold">{rp(e.jumlah)}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="mt-2 text-right text-xs text-slate-600">Total pengeluaran <b className="font-mono text-slate-900">{rp(r.total)}</b></div>
    </div>
  );
}

export default function CekStruk() {
  const today = useSettings().data?.today ?? "";
  const [filter] = useOutletFilter();
  const [status, setStatus] = useState<"belum" | "semua">("belum");
  const [sumber, setSumber] = useState<"struk" | "semua">("semua");
  const [dari, setDari] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const qc = useQueryClient();
  const key = ["cek-struk", filter, status, sumber, dari];
  const q = useQuery({
    queryKey: key,
    queryFn: () => apiGet<CekStrukList>(`/cek-struk?${outletParam(filter)}&status=${status}&sumber=${sumber}${dari ? `&dari=${dari}` : ""}`),
  });
  const tick = useMutation({
    mutationFn: ({ id, body }: { id: string; body: CekItemInput[] }) => apiPost<CekStrukReport>(`/cek-struk/${id}`, body),
    onSuccess: (r) => {
      // Update in place so a fully-checked report doesn't jump away mid-click; refetch later.
      qc.setQueryData<CekStrukList>(key, (old) => old && {
        ...old,
        reports: old.reports.map((x) => (x.id === r.id ? r : x)),
        item_dicek: old.item_dicek - (old.reports.find((x) => x.id === r.id)?.dicek ?? 0) + r.dicek,
      });
      if (r.dicek === r.pengeluaran.length) toast.success(`${r.outlet} ${tgl(r.tanggal, false)} ${r.shift}: semua item cocok`);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const d = q.isError ? undefined : q.data;
  const rows = d?.reports ?? [];

  return (
    <AppShell role="pemilik">
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-6">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight text-slate-900">
            <ReceiptText className="size-7 text-amber-600" /> Cek struk & pengeluaran
          </h1>
          <p className="text-sm text-slate-600">Cocokkan tiap item pengeluaran dengan foto struk, lalu centang. Default 14 hari terakhir.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <Seg value={status} onChange={setStatus} options={[["belum", "Belum lengkap"], ["semua", "Semua"]]} testid="cek-status" />
          <Seg value={sumber} onChange={setSumber} options={[["semua", "Semua pengeluaran"], ["struk", "Hanya dari struk"]]} testid="cek-sumber" />
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            Sejak <Input type="date" max={today} value={dari} onChange={(e) => setDari(e.target.value)} className="h-9 w-40" data-testid="cek-dari" />
          </label>
          {d && (
            <span className="ml-auto font-mono text-sm font-bold text-slate-800" data-testid="cek-summary">
              {d.item_dicek}/{d.item_total} item dicek
            </span>
          )}
        </div>

        {q.isLoading && <p className="text-sm text-slate-500">Memuat…</p>}
        {q.isError && <p className="text-sm text-red-700">{errMsg(q.error)}</p>}
        {d && rows.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500" data-testid="cek-empty">
            {status === "belum" ? "Semua pengeluaran di periode ini sudah dicek." : "Tidak ada pengeluaran di periode ini."}
          </p>
        )}
        <div className="space-y-3">
          {rows.map((r) => (
            <ReportCard key={r.id} r={r} busy={tick.isPending} onPhoto={setPhoto} onTick={(body) => tick.mutate({ id: r.id, body })} />
          ))}
        </div>
      </div>
      <Dialog open={!!photo} onOpenChange={(o) => !o && setPhoto(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader><DialogTitle>Foto struk</DialogTitle></DialogHeader>
          {photo && <img src={`/api/quality/photo/${photo}`} alt="Foto struk besar" className="max-h-[75svh] w-full rounded-lg object-contain" />}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
