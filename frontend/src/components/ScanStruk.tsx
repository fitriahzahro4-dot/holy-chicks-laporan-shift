import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { compress } from "@/components/FotoShift";
import { apiPost } from "@/lib/api";
import { errMsg, rp } from "@/lib/format";
import type { Expense, Struk, StrukUpload } from "@/lib/types";

export const edited = (e: Expense) => !!e.struk_id && (e.nama !== e.ai_nama || e.jumlah !== e.ai_jumlah);

/** Button: photo of a receipt -> AI reads it -> one expense row per item (still editable). */
export function ScanStruk({ outlet, onItems }: { outlet: string; onItems: (rows: Expense[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const scan = useMutation({
    mutationFn: async (file: File) => apiPost<Struk>("/struk", { photo: await compress(file, 1600), outlet } satisfies StrukUpload),
    onSuccess: (s) => {
      onItems(s.items.map((it) => ({ nama: it.nama, jumlah: it.jumlah, struk_id: s.id, ai_nama: it.nama, ai_jumlah: it.jumlah })));
      const sum = s.items.reduce((a, b) => a + b.jumlah, 0);
      const where = s.toko ? ` dari ${s.toko}` : "";
      if (s.total && Math.abs(s.total - sum) > 1) {
        toast.warning(`${s.items.length} barang${where}: jumlah ${rp(sum)}, tapi total struk ${rp(s.total)}. Cek lagi ya.`, { duration: 8000 });
      } else {
        toast.success(`${s.items.length} barang${where} masuk pengeluaran (${rp(sum)}). Cek & ubah kalau salah baca.`);
      }
    },
    onError: (e) => toast.error(errMsg(e, "Gagal membaca struk")),
  });

  return (
    <>
      <Button type="button" variant="outline" className="border-amber-300 text-amber-800" disabled={scan.isPending}
        onClick={() => input.current?.click()} data-testid="scan-struk-button">
        {scan.isPending ? <><Loader2 className="animate-spin" /> Membaca struk…</> : <><ReceiptText /> Scan struk</>}
      </Button>
      <input ref={input} type="file" accept="image/*" className="hidden" data-testid="scan-struk-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) scan.mutate(f);
          e.target.value = "";
        }} />
    </>
  );
}

/** Small chips under an expense row: "dari struk" (opens photo) + "diubah" with the AI's original reading. */
export function StrukChips({ e, testid }: { e: Expense; testid: string }) {
  if (!e.struk_id) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]" data-testid={testid}>
      <a href={`/api/quality/photo/${e.struk_id}`} target="_blank" rel="noreferrer" data-testid={`${testid}-photo`}
        className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800 hover:bg-amber-200">
        dari struk (AI)
      </a>
      {edited(e) && (
        <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-800" data-testid={`${testid}-edited`}>
          diubah · AI baca: {e.ai_nama} {rp(e.ai_jumlah ?? 0)}
        </span>
      )}
    </div>
  );
}
