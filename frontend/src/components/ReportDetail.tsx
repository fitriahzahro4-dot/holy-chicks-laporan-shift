import { StrukChips } from "@/components/ScanStruk";
import { Link } from "react-router-dom";
import { Pencil, Trash2, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { RincianList } from "@/components/ReportForm";
import { num, rp, tgl } from "@/lib/format";
import type { Report } from "@/lib/types";

const LABEL: Record<string, string> = {
  paket_a: "Paket A", paket_b: "Paket B", paket_c: "Paket C", sambal: "Sambal", nasi: "Nasi",
  kulit: "Kulit Crispy", ceker: "Ceker", usus: "Usus Crispy", kailan: "Kailan",
};

const items = (m: Record<string, number>) =>
  Object.entries(m).filter(([, v]) => v).map(([k, v]) => `${num(v)} ${LABEL[k] ?? k}`).join(", ") || "—";

export default function ReportDetail({ r, onDelete, editable }: { r: Report; onDelete?: () => void; editable: boolean }) {
  const s = r.ringkasan;
  return (
    <div className="space-y-4" data-testid="report-detail">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{r.shift}</Badge>
        <Badge variant="outline">{r.source === "import" ? `Impor · baris ${r.sheet_row}` : "Dari aplikasi"}</Badge>
        {r.flags.length > 0 && !r.resolved && <Badge className="bg-red-100 text-red-800">Perlu dicek</Badge>}
      </div>
      {r.flags.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" data-testid="detail-flags">
          <div className="mb-1 flex items-center gap-1.5 font-semibold"><TriangleAlert className="size-4" /> Catatan pengecekan</div>
          <ul className="list-disc space-y-0.5 pl-5">{r.flags.map((f, i) => <li key={i}>{f}</li>)}</ul>
        </div>
      )}
      {r.carry && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="detail-carry">
          Sisa terkunci dari {tgl(r.carry.tanggal, false)} {r.carry.shift} · {r.carry.kasir || "-"}: ayam {num(r.carry.sisa_ayam)}, beras {num(r.carry.sisa_beras)}
        </p>
      )}
      {r.koreksi && (
        <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900" data-testid="detail-koreksi">
          Koreksi {r.koreksi.status} · “{r.koreksi.alasan}”
        </p>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="text-slate-500">Tanggal</dt><dd className="font-medium" data-testid="detail-tanggal">{tgl(r.tanggal)}</dd>
        <dt className="text-slate-500">Kasir</dt><dd className="font-medium" data-testid="detail-kasir">{r.kasir}{r.sisa_dari && ` (sisa dari ${r.sisa_dari})`}</dd>
        <dt className="text-slate-500">Stok ayam</dt><dd className="font-mono">{r.stok_ayam.map(num).join(" + ") || 0} = {num(s.total_stok_ayam)} · sisa {num(r.sisa_ayam)}</dd>
        <dt className="text-slate-500">Beras</dt><dd className="font-mono">stok {num(r.stok_beras)} · sisa {num(r.sisa_beras)} · {num(s.nasi_porsi)} porsi</dd>
        <dt className="text-slate-500">Sisa sebelumnya</dt><dd>{items(r.sisa_sebelumnya)}</dd>
        <dt className="text-slate-500">Sisa sekarang</dt><dd>{items(r.sisa_sekarang)}</dd>
        <dt className="text-slate-500">QRIS</dt><dd className="font-mono">{rp(r.qris)} {r.qris_jam && `· ${r.qris_jam}`}</dd>
        <dt className="text-slate-500">Terjual</dt>
        <dd>{Object.entries(s.terjual).filter(([, v]) => v).map(([k, v]) => `${LABEL[k]} ${num(v)}`).join(", ") || "—"}</dd>
      </dl>
      <div>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-600">Pengeluaran</h4>
        {r.pengeluaran.length === 0 ? <p className="text-sm text-slate-500">Tidak ada</p> : (
          <ul className="space-y-1 text-sm" data-testid="detail-expenses">
            {r.pengeluaran.map((e, i) => (
              <li key={i}>
                <div className="flex justify-between"><span>{e.nama}</span><span className="font-mono">{rp(e.jumlah)}</span></div>
                <StrukChips e={e} testid={`detail-expense-struk-${i}`} />
              </li>
            ))}
          </ul>
        )}
      </div>
      {r.source === "import" && r.sheet_omset != null && (
        <p className="text-xs text-slate-500">Di sheet lama: omset {rp(r.sheet_omset)} · setor {rp(r.sheet_setor)}</p>
      )}
      {r.catatan && <p className="rounded-md bg-slate-50 p-2 text-sm">{r.catatan}</p>}
      <div>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-600">Rincian hitungan</h4>
        <RincianList s={s} />
      </div>
      {editable && (
        <div className="flex gap-2 pt-2">
          <Link to={`/pemilik/laporan/${r.id}`} className={buttonVariants({ variant: "default" })} data-testid="detail-edit-button">
            <Pencil /> Edit
          </Link>
          {onDelete && (
            <Button variant="destructive" onClick={onDelete} data-testid="detail-delete-button"><Trash2 /> Hapus</Button>
          )}
        </div>
      )}
    </div>
  );
}
