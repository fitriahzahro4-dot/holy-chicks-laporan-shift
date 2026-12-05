import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, CloudCheck, Loader2, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import ReportForm, { emptyReport } from "@/components/ReportForm";
import ReportDetail from "@/components/ReportDetail";
import { withCarry } from "@/components/CarryLocked";
import { AjukanPindahKasir } from "@/components/AjukanPindah";
import { TutupKasir } from "@/components/TutupOutlet";
import { FotoShift } from "@/components/FotoShift";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { errMsg, rp, tgl } from "@/lib/format";
import { useMe, useSettings } from "@/lib/hooks";
import type { CarryResponse, Draft, DraftInput, OkResponse, Report, ReportInput } from "@/lib/types";

const jam = (iso: string) => new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

function KasirBody({ today, nama, outlet, draft }: { today: string; nama: string; outlet: string; draft: Draft | null }) {
  const settings = useSettings();
  const qc = useQueryClient();
  const [form, setForm] = useState<ReportInput>(() => (draft ? { ...draft.report, tanggal: today, outlet } : emptyReport(today, nama, outlet)));
  const [savedAt, setSavedAt] = useState<string | null>(draft?.updated_at ?? null);
  const [dirty, setDirty] = useState(false);
  const restored = useRef(!!draft);
  const [open, setOpen] = useState<Report | null>(null);
  const mine = useQuery({ queryKey: ["reports", "mine"], queryFn: () => apiGet<Report[]>("/reports/mine") });
  const carryQ = useQuery({
    queryKey: ["reports", "carryover", form.shift],
    queryFn: () => apiGet<CarryResponse>(`/reports/carryover?shift=${form.shift}`),
  });
  const carry = carryQ.isError ? null : carryQ.data?.carry ?? null;
  // Beras carry already folded into stok_beras, so switching shift keeps the typed "beras masuk".
  const appliedBeras = useRef(draft?.applied_beras ?? 0);
  useEffect(() => {
    if (!carryQ.data) return;
    const c = carryQ.data.carry;
    setForm((f) => withCarry(f, c, appliedBeras.current));
    appliedBeras.current = c?.sisa_beras ?? 0;
  }, [carryQ.data]);
  // Draft: autosave 1.5 s after the last change, plus a manual "Simpan draf" button.
  const saveDraft = useMutation({
    mutationFn: (f: ReportInput) => apiPut<Draft>("/drafts/mine", { report: f, applied_beras: appliedBeras.current } satisfies DraftInput),
    onSuccess: (d) => {
      setSavedAt(d.updated_at);
      setDirty(false);
    },
  });
  const discard = useMutation({ mutationFn: () => apiDelete<OkResponse>("/drafts/mine") });
  const edit = (f: ReportInput) => {
    setForm(f);
    setDirty(true);
  };
  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => saveDraft.mutate(form), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, dirty]);
  useEffect(() => {
    if (restored.current) toast.info(`Draf laporan dipulihkan (tersimpan ${jam(draft!.updated_at)})`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const restart = () => {
    discard.mutate();
    appliedBeras.current = carry?.sisa_beras ?? 0;
    setForm(withCarry({ ...emptyReport(today, nama, outlet), shift: form.shift }, carry, 0));
    setDirty(false);
    setSavedAt(null);
    toast.success("Form dikosongkan");
  };

  const save = useMutation({
    mutationFn: () => apiPost<Report>("/reports", form),
    onSuccess: (r) => {
      toast.success(r.koreksi ? "Laporan tersimpan · koreksi dikirim ke pemilik" : `Laporan tersimpan · setor ${rp(r.ringkasan.jumlah_disetor)}`);
      qc.invalidateQueries({ queryKey: ["reports"] });
      appliedBeras.current = carry?.sisa_beras ?? 0;
      setForm(withCarry({ ...emptyReport(today, nama, outlet), shift: form.shift }, carry, 0));
      setDirty(false);
      setSavedAt(null);
      discard.mutate();
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menyimpan laporan")),
  });

  return (
    <>
      <div className="mx-auto max-w-2xl px-4 pt-5">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Laporan shift baru</h1>
        <p className="text-sm text-slate-600">{tgl(today)} · isi di akhir shift, angka dihitung otomatis.</p>
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="my-reports">
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-800">
            <ClipboardList className="size-4 text-amber-600" /> Laporan saya hari ini
          </div>
          {mine.isError || !mine.data?.length ? (
            <p className="text-sm text-slate-500" data-testid="my-reports-empty">Belum ada laporan hari ini.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {mine.data.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setOpen(r)} data-testid={`my-report-${r.id}`}
                    className="flex w-full items-center gap-2 py-2 text-left text-sm hover:text-amber-700">
                    <CheckCircle2 className="size-4 text-green-600" />
                    <span className="font-semibold">Shift {r.shift}</span>
                    <span className="ml-auto font-mono">{rp(r.ringkasan.jumlah_disetor)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600" data-testid="draft-status">
          {saveDraft.isPending ? (
            <><Loader2 className="size-3.5 animate-spin" /> Menyimpan draf…</>
          ) : savedAt && !dirty ? (
            <><CloudCheck className="size-3.5 text-green-600" /> Draf tersimpan {jam(savedAt)} · aman kalau browser ditutup</>
          ) : dirty ? (
            <><Save className="size-3.5" /> Perubahan belum tersimpan…</>
          ) : (
            <><Save className="size-3.5" /> Isian tersimpan otomatis sebagai draf sampai laporan dikirim</>
          )}
          {(savedAt || dirty) && (
            <Button size="xs" variant="ghost" className="ml-auto text-red-700" onClick={restart} data-testid="draft-restart">
              <RotateCcw /> Mulai ulang
            </Button>
          )}
        </div>
        <FotoShift shift={form.shift} />
        <TutupKasir outlet={outlet} shift={form.shift} />
        <AjukanPindahKasir outlet={outlet} defaultShift={form.shift} />
      </div>
      <ReportForm value={form} onChange={edit} produk={settings.data?.produk ?? []} canEditDate={false}
        carry={carry} carryExpected={carryQ.data?.expected ?? true}
        onSubmit={() => save.mutate()} submitting={save.isPending} submitLabel="Kirim"
        extraActions={
          <>
            <Button type="button" variant="secondary" size="icon" aria-label="Simpan draf" title="Simpan draf" disabled={saveDraft.isPending}
              onClick={() => saveDraft.mutate(form, { onSuccess: () => toast.success("Draf tersimpan, aman ditutup") })} data-testid="save-draft">
              {saveDraft.isPending ? <Loader2 className="animate-spin" /> : <Save />}
            </Button>
          </>
        } />
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>Laporan shift {open?.shift}</DialogTitle></DialogHeader>
          {open && <ReportDetail r={open} editable={false} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function Kasir() {
  const me = useMe();
  const settings = useSettings();
  // Load the saved draft before mounting the form so it starts from it.
  const draft = useQuery({ queryKey: ["drafts", "mine"], queryFn: () => apiGet<Draft | null>("/drafts/mine"), staleTime: Infinity, gcTime: 0 });
  return (
    <AppShell role="kasir">
      {me.data && settings.data && (draft.isSuccess || draft.isError) ? (
        <KasirBody today={settings.data.today} nama={me.data.nama} outlet={me.data.outlet ?? "PDW"} draft={draft.data ?? null} />
      ) : (
        <div className="mx-auto max-w-2xl p-6 text-sm text-slate-500">Memuat…</div>
      )}
    </AppShell>
  );
}
