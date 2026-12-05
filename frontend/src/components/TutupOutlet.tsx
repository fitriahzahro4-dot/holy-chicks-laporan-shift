import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DoorClosed, DoorOpen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errMsg, tgl } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import { useOutlets } from "@/lib/outlet";
import type { Closure, ClosureInput, OkResponse, ShiftName } from "@/lib/types";
import { cn } from "@/lib/utils";

const KEY = ["closures"];
const invalidateAll = (qc: ReturnType<typeof useQueryClient>) =>
  ["closures", "reports", "evaluasi"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

export function useClosures(outlet = "all") {
  return useQuery({ queryKey: [...KEY, outlet], queryFn: () => apiGet<Closure[]>(`/closures?outlet=${outlet}`) });
}

export function useCloseMutation(onDone?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: ClosureInput) => apiPost<Closure>("/closures", b),
    onSuccess: (c) => {
      toast.success(`${c.outlet} ditandai tutup shift ${c.shift} ${tgl(c.tanggal, false)}`);
      invalidateAll(qc);
      onDone?.();
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menandai tutup")),
  });
}

function useReopen() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiDelete<OkResponse>(`/closures/${id}`),
    onSuccess: () => {
      toast.success("Outlet dibuka lagi");
      invalidateAll(qc);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
}

/** Kasir: mark the own outlet closed for a shift today (e.g. "SDG tutup malam ini"). */
export function TutupKasir({ outlet, shift }: { outlet: string; shift: ShiftName }) {
  const today = useSettings().data?.today;
  const list = useClosures();
  const close = useCloseMutation();
  const reopen = useReopen();
  const mine = (list.isError ? [] : list.data ?? []).filter((c) => c.tanggal === today);
  const malam = mine.find((c) => c.shift === "Malam");
  const current = mine.find((c) => c.shift === shift);

  return (
    <div className="mt-4 space-y-2" data-testid="kasir-closure">
      {current && (
        <div className="rounded-xl border border-slate-300 bg-slate-100 p-3 text-sm text-slate-800" data-testid="kasir-closure-current">
          <b>{outlet} ditandai tutup shift {shift} hari ini.</b> Laporan shift ini tidak diperlukan.
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        {malam ? (
          <>
            <DoorClosed className="size-4 text-slate-700" />
            <span className="text-sm font-semibold text-slate-800" data-testid="kasir-closure-status">{outlet} tutup malam ini</span>
            <Button size="sm" variant="outline" className="ml-auto" disabled={reopen.isPending}
              onClick={() => reopen.mutate(malam.id)} data-testid="kasir-closure-reopen">
              <DoorOpen /> Batal, tetap buka
            </Button>
          </>
        ) : (
          <>
            <DoorOpen className="size-4 text-green-700" />
            <span className="text-sm text-slate-700">Outlet tidak buka shift malam?</span>
            <Button size="sm" variant="outline" className="ml-auto" disabled={close.isPending}
              onClick={() => close.mutate({ outlet, tanggal: "", shift: "Malam", alasan: "" })} data-testid="kasir-closure-close-malam">
              <DoorClosed /> {outlet} tutup malam ini
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** Owner: mark any outlet/date/shift closed and see recent closures. */
export function TutupPemilik() {
  const today = useSettings().data?.today ?? "";
  const outlets = useOutlets();
  const labels = Object.fromEntries(outlets.map((o) => [o.code, o.nama]));
  const [f, setF] = useState<ClosureInput | null>(null);
  const form = f ?? { outlet: "SDG", tanggal: today, shift: "Malam" as ShiftName, alasan: "" };
  const set = (p: Partial<ClosureInput>) => setF({ ...form, ...p });
  const list = useClosures();
  const close = useCloseMutation(() => setF({ ...form, alasan: "" }));
  const reopen = useReopen();
  const rows = (list.isError ? [] : list.data ?? []).filter((c) => c.tanggal >= today).slice(0, 8);
  const past = (list.isError ? [] : list.data ?? []).filter((c) => c.tanggal < today).slice(0, 4);

  return (
    <Card className="shadow-sm" data-testid="owner-closure-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><DoorClosed className="size-4 text-slate-700" /> Outlet tutup</CardTitle>
        <CardDescription>Shift yang ditandai tutup tidak perlu laporan dan dilewati di Evaluasi Stok.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <Select value={form.outlet} onValueChange={(v) => set({ outlet: v as string })}>
            <SelectTrigger className="w-full" data-testid="closure-outlet"><SelectValue>{(v) => labels[v as string] ?? "Outlet"}</SelectValue></SelectTrigger>
            <SelectContent>
              {outlets.map((o) => <SelectItem key={o.code} value={o.code} data-testid={`closure-outlet-${o.code.toLowerCase()}`}>{o.nama}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input type="date" value={form.tanggal} onChange={(e) => set({ tanggal: e.target.value })} data-testid="closure-tanggal" />
        </div>
        <div className="grid grid-cols-2 rounded-lg border border-slate-300 bg-slate-50 p-1" role="radiogroup">
          {(["Pagi", "Malam"] as const).map((sh) => (
            <button key={sh} type="button" role="radio" aria-checked={form.shift === sh} onClick={() => set({ shift: sh })} data-testid={`closure-shift-${sh.toLowerCase()}`}
              className={cn("rounded-md py-1.5 text-sm font-semibold transition-colors", form.shift === sh ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900")}>
              {sh}
            </button>
          ))}
        </div>
        <Input placeholder="Alasan (opsional)" value={form.alasan} onChange={(e) => set({ alasan: e.target.value })} data-testid="closure-alasan" />
        <Button className="w-full bg-slate-900 font-bold hover:bg-slate-800" disabled={!form.tanggal || close.isPending}
          onClick={() => close.mutate(form)} data-testid="closure-submit">
          Tandai tutup
        </Button>
        {[...rows, ...past].length > 0 && (
          <ul className="divide-y divide-slate-100" data-testid="closure-list">
            {[...rows, ...past].map((c) => (
              <li key={c.id} className={cn("flex items-center gap-2 py-1.5", c.tanggal < today && "opacity-60")} data-testid={`closure-item-${c.id}`}>
                <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">{c.outlet}</span>
                <span className="flex-1">
                  {tgl(c.tanggal, false)} · {c.shift}
                  <span className="block text-[11px] text-slate-500">{c.created_by}{c.alasan && ` · ${c.alasan}`}</span>
                </span>
                <Button size="xs" variant="ghost" disabled={reopen.isPending} onClick={() => reopen.mutate(c.id)} data-testid={`closure-reopen-${c.id}`}>Buka</Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
