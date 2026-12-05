import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import ReportForm, { emptyReport } from "@/components/ReportForm";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { errMsg, rp, tgl } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import { getOutletFilter } from "@/lib/outlet";
import type { PriceItem, Report, ReportInput } from "@/lib/types";

const toInput = (r: Report): ReportInput => ({
  outlet: r.outlet, tanggal: r.tanggal, shift: r.shift, kasir: r.kasir, sisa_dari: r.sisa_dari, stok_ayam: r.stok_ayam.length ? r.stok_ayam : [0],
  stok_beras: r.stok_beras, sisa_ayam: r.sisa_ayam, sisa_beras: r.sisa_beras, sisa_sebelumnya: r.sisa_sebelumnya,
  sisa_sekarang: r.sisa_sekarang, uang_kas_qty: r.uang_kas_qty, sambal4_qty: r.sambal4_qty, kulit_extra_qty: r.kulit_extra_qty,
  nasi_porsi_manual: r.nasi_porsi_manual, ayam_terjual_manual: r.ayam_terjual_manual ?? null, qris: r.qris, qris_jam: r.qris_jam, pengeluaran: r.pengeluaran, catatan: r.catatan,
});

function EditBody({ report, produk }: { report: Report; produk: PriceItem[] }) {
  const [form, setForm] = useState<ReportInput>(() => toInput(report));
  const qc = useQueryClient();
  const nav = useNavigate();
  const save = useMutation({
    mutationFn: () => apiPut<Report>(`/reports/${report.id}`, form),
    onSuccess: (r) => {
      toast.success(`Perubahan disimpan · setor ${rp(r.ringkasan.jumlah_disetor)}`);
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      nav(-1);
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menyimpan")),
  });
  // Edit form shows the prices that were active when the report was made.
  const snap = produk.map((p) => ({ ...p, harga: report.harga[p.key] ?? p.harga }));
  return (
    <>
      <div className="mx-auto max-w-2xl px-4 pt-5">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900" data-testid="edit-title">Edit laporan</h1>
        <p className="text-sm text-slate-600">
          {report.outlet} · {tgl(report.tanggal)} · {report.shift} · {report.kasir}
          {report.source === "import" && ` · baris sheet lama ${report.sheet_row}`}
        </p>
      </div>
      <ReportForm value={form} onChange={setForm} produk={snap} canEditDate onSubmit={() => save.mutate()}
        submitting={save.isPending} submitLabel="Simpan" />
    </>
  );
}

function NewBody({ today, produk }: { today: string; produk: PriceItem[] }) {
  const [form, setForm] = useState<ReportInput>(() => {
    const f = getOutletFilter();
    return emptyReport(today, "", f === "all" ? "PDW" : f);
  });
  const qc = useQueryClient();
  const nav = useNavigate();
  const save = useMutation({
    mutationFn: () => apiPost<Report>("/reports", form),
    onSuccess: () => {
      toast.success("Laporan tersimpan");
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      nav("/pemilik/riwayat");
    },
    onError: (e) => toast.error(errMsg(e, "Gagal menyimpan")),
  });
  return (
    <>
      <div className="mx-auto max-w-2xl px-4 pt-5">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Laporan baru (pemilik)</h1>
        <p className="text-sm text-slate-600">Pemilik bisa memilih tanggal mana saja.</p>
      </div>
      <ReportForm value={form} onChange={setForm} produk={produk} canEditDate onSubmit={() => save.mutate()}
        submitting={save.isPending} submitLabel="Simpan" />
    </>
  );
}

export default function OwnerReportEditor() {
  const { id } = useParams();
  const settings = useSettings();
  const report = useQuery({ queryKey: ["reports", "one", id], queryFn: () => apiGet<Report>(`/reports/${id}`), enabled: !!id });
  const ready = settings.data && (!id || report.data);
  return (
    <AppShell role="pemilik">
      {!ready ? (
        <div className="mx-auto max-w-2xl p-6 text-sm text-slate-500" data-testid="editor-loading">
          {report.isError ? "Laporan tidak ditemukan." : "Memuat…"}
        </div>
      ) : id && report.data ? (
        <EditBody report={report.data} produk={settings.data!.produk} />
      ) : (
        <NewBody today={settings.data!.today} produk={settings.data!.produk} />
      )}
    </AppShell>
  );
}
