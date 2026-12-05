import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Check, CheckCheck, Pencil, PartyPopper, Send, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg, num, rp, tgl } from "@/lib/format";
import type { Report } from "@/lib/types";
import { outletParam, useOutletFilter } from "@/lib/outlet";

const LABEL: Record<string, string> = {
  paket_a: "Paket A", paket_b: "Paket B", paket_c: "Paket C", sambal: "Sambal", nasi: "Nasi",
  kulit: "Kulit Crispy", ceker: "Ceker", usus: "Usus Crispy", kailan: "Kailan",
};

function KoreksiCard({ r }: { r: Report }) {
  const qc = useQueryClient();
  const decide = useMutation({
    mutationFn: (action: "setujui" | "tolak") => apiPost<Report>(`/reports/${r.id}/koreksi`, { action }),
    onSuccess: (_, action) => {
      toast.success(action === "setujui" ? "Koreksi disetujui, laporan dihitung ulang" : "Koreksi ditolak");
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["evaluasi"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const k = r.koreksi!;
  const c = r.carry;
  const lines: [string, number, number][] = [
    ["Sisa ayam diterima", c?.sisa_ayam ?? r.stok_ayam[0] ?? 0, k.sisa_ayam],
    ["Sisa beras diterima", c?.sisa_beras ?? 0, k.sisa_beras],
    ...Object.keys(LABEL)
      .filter((key) => (c?.sisa_sekarang[key] ?? 0) !== (k.sisa_sebelumnya[key] ?? 0) || k.sisa_sebelumnya[key])
      .map((key) => [LABEL[key], c?.sisa_sekarang[key] ?? 0, k.sisa_sebelumnya[key] ?? 0] as [string, number, number]),
  ];
  return (
    <li className="animate-rise rounded-xl border border-blue-200 bg-white p-4 shadow-sm" data-testid={`koreksi-item-${r.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge className="bg-slate-900 text-white">{r.outlet}</Badge>
        <span className="font-bold text-slate-900">{tgl(r.tanggal)}</span>
        <Badge variant="secondary">{r.shift}</Badge>
        <span className="text-sm text-slate-600">diajukan {k.diajukan_oleh}</span>
        {c && <span className="ml-auto text-xs text-slate-500">sisa dari {tgl(c.tanggal, false)} {c.shift} · {c.kasir}</span>}
      </div>
      <p className="mt-2 rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900">“{k.alasan}”</p>
      <table className="mt-2 w-full text-sm">
        <thead><tr className="text-left text-xs text-slate-500"><th className="font-semibold">Item</th><th className="text-right font-semibold">Terkunci</th><th className="text-right font-semibold">Usulan kasir</th></tr></thead>
        <tbody>
          {lines.map(([label, a, b]) => (
            <tr key={label} className={a !== b ? "font-semibold text-blue-900" : "text-slate-600"}>
              <td className="py-0.5">{label}</td><td className="text-right font-mono">{num(a)}</td><td className="text-right font-mono">{num(b)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => decide.mutate("setujui")} disabled={decide.isPending} data-testid={`koreksi-approve-${r.id}`}>
          <Check /> Setujui
        </Button>
        <Button size="sm" variant="outline" onClick={() => decide.mutate("tolak")} disabled={decide.isPending} data-testid={`koreksi-reject-${r.id}`}>
          <X /> Tolak
        </Button>
      </div>
    </li>
  );
}

export default function CekData() {
  const qc = useQueryClient();
  const [outlet] = useOutletFilter();
  const op = outletParam(outlet);
  const list = useQuery({ queryKey: ["reports", "cek", outlet], queryFn: () => apiGet<Report[]>(`/reports?cek=true&${op}`) });
  const resolve = useMutation({
    mutationFn: (id: string) => apiPost<Report>(`/reports/${id}/resolve`, { resolved: true }),
    onSuccess: () => {
      toast.success("Ditandai sudah dicek");
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const rows = list.isError ? [] : list.data ?? [];
  const kq = useQuery({ queryKey: ["reports", "koreksi", outlet], queryFn: () => apiGet<Report[]>(`/reports?koreksi=menunggu&${op}`) });
  const koreksi = kq.isError ? [] : kq.data ?? [];

  return (
    <AppShell role="pemilik">
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Data perlu dicek</h1>
          <p className="max-w-2xl text-sm text-slate-600">
            Laporan dari sheet lama yang tanggalnya tidak lengkap, ganda, atau angkanya berbeda dengan hitungan. Perbaiki lewat Edit, lalu tandai sudah dicek.
          </p>
        </div>
        {koreksi.length > 0 && (
          <section className="space-y-3" data-testid="koreksi-section">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Send className="size-4 text-blue-600" /> Permintaan koreksi stok ({koreksi.length})
            </h2>
            <ul className="space-y-3">{koreksi.map((r) => <KoreksiCard key={r.id} r={r} />)}</ul>
          </section>
        )}
        {list.isLoading && <p className="text-sm text-slate-500">Memuat…</p>}
        {!list.isLoading && rows.length === 0 && (
          <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-5 text-green-900" data-testid="cek-empty">
            <PartyPopper className="size-5" /> Semua data sudah bersih.
          </div>
        )}
        <ul className="space-y-3" data-testid="cek-list">
          {rows.map((r) => (
            <li key={r.id} className="animate-rise rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid={`cek-item-${r.id}`}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-slate-900 text-white">{r.outlet}</Badge>
                <span className="font-bold text-slate-900">{tgl(r.tanggal)}</span>
                <Badge variant="secondary">{r.shift}</Badge>
                <span className="text-sm text-slate-600">{r.kasir || "Tanpa nama"}</span>
                {r.sheet_row && <Badge variant="outline" className="font-mono">baris {r.sheet_row}</Badge>}
                <span className="ml-auto font-mono text-sm">omset {rp(r.ringkasan.omset)} · setor {rp(r.ringkasan.jumlah_disetor)}</span>
              </div>
              <ul className="mt-2 space-y-1 text-sm text-red-800">
                {r.flags.map((f, i) => (
                  <li key={i} className="flex gap-1.5"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {f}</li>
                ))}
              </ul>
              <div className="mt-3 flex gap-2">
                <Link to={`/pemilik/laporan/${r.id}`} className={buttonVariants({ variant: "outline", size: "sm" })} data-testid={`cek-edit-${r.id}`}>
                  <Pencil /> Edit
                </Link>
                <Button size="sm" onClick={() => resolve.mutate(r.id)} disabled={resolve.isPending} data-testid={`cek-resolve-${r.id}`}>
                  <CheckCheck /> Sudah dicek
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </AppShell>
  );
}
