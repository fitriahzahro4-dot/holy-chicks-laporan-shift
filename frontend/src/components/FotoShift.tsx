import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ImagePlus, Loader2, RotateCw, Sparkles, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiGet, apiPost } from "@/lib/api";
import { errMsg, tgl } from "@/lib/format";
import type { Quality, QualityAspect, QualityUpload, ShiftName } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX = 6;

/** Resize to max 1280px and re-encode as JPEG so uploads stay small. */
export async function compress(file: File, max = 1280): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL("image/jpeg", 0.78);
}

export function Stars({ n, size = "size-4", testid, empty = "Tidak terlihat" }: { n: number | null; size?: string; testid?: string; empty?: string }) {
  if (n == null) return <span className="text-xs text-slate-400" data-testid={testid}>{empty}</span>;
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${n} dari 5 bintang`} data-testid={testid} data-stars={n}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn(size, i <= n ? "fill-amber-400 text-amber-400" : "fill-slate-200 text-slate-200")} />
      ))}
    </span>
  );
}

function AspectRow({ label, a, testid }: { label: string; a: QualityAspect; testid: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-600">{label}</span>
        <span className="ml-auto"><Stars n={a.bintang} testid={`${testid}-stars`} /></span>
      </div>
      {a.catatan && <p className="mt-0.5 text-xs text-slate-600" data-testid={`${testid}-note`}>{a.catatan}</p>}
    </div>
  );
}

/** Full result card: overall stars, both aspects, photos. */
export const isStuck = (q: Quality) => q.status === "menilai" && Date.now() - new Date(q.created_at).getTime() > 120_000;
export const ratingRefetch = (rows: Quality[] | undefined) => (rows?.some((r) => r.status === "menilai" && !isStuck(r)) ? 4000 : false);

export function QualityResult({ q, onRetry, retrying }: { q: Quality; onRetry?: () => void; retrying?: boolean }) {
  const [big, setBig] = useState<string | null>(null);
  const failed = q.status === "gagal" || isStuck(q);
  return (
    <div className="animate-rise space-y-2" data-testid={`quality-${q.id}`}>
      <div className="flex items-center gap-2">
        <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">{q.outlet}</span>
        <span className="text-sm font-semibold text-slate-800">{tgl(q.tanggal, false)} · {q.shift}</span>
        <span className="text-xs text-slate-500">{q.kasir}</span>
        {q.status === "ok" && <span className="ml-auto"><Stars n={q.keseluruhan} size="size-5" testid={`quality-overall-${q.id}`} /></span>}
      </div>
      {q.status === "menilai" && !failed && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> AI sedang menilai…</p>}
      {failed && (
        <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800" data-testid={`quality-error-${q.id}`}>
          {q.error || "Penilaian terhenti, coba nilai ulang"}
          {onRetry && (
            <Button size="xs" variant="outline" className="ml-auto" disabled={retrying} onClick={onRetry} data-testid={`quality-retry-${q.id}`}>
              <RotateCw /> Nilai ulang
            </Button>
          )}
        </div>
      )}
      {q.status === "ok" && (
        <>
          <div className="grid gap-1.5 sm:grid-cols-2">
            <AspectRow label="Gorengan" a={q.gorengan} testid={`quality-gorengan-${q.id}`} />
            <AspectRow label="Kebersihan" a={q.kebersihan} testid={`quality-kebersihan-${q.id}`} />
          </div>
          {q.catatan && <p className="flex gap-1.5 text-xs text-slate-700" data-testid={`quality-note-${q.id}`}><Sparkles className="mt-0.5 size-3.5 shrink-0 text-amber-600" /> {q.catatan}</p>}
        </>
      )}
      <div className="flex gap-1.5 overflow-x-auto">
        {q.photo_ids.map((p) => (
          <button key={p} type="button" onClick={() => setBig(p)} className="shrink-0" data-testid={`quality-photo-${p}`}>
            <img src={`/api/quality/photo/${p}`} alt="Foto shift" loading="lazy" className="size-14 rounded-md object-cover ring-1 ring-slate-200 transition-transform hover:scale-105" />
          </button>
        ))}
      </div>
      <Dialog open={!!big} onOpenChange={(o) => !o && setBig(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader><DialogTitle>Foto shift</DialogTitle></DialogHeader>
          {big && <img src={`/api/quality/photo/${big}`} alt="Foto shift besar" className="max-h-[70svh] w-full rounded-lg object-contain" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Kasir: pick shift photos, AI rates them, score shows right away. */
export function FotoShift({ shift }: { shift: ShiftName }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const mine = useQuery({
    queryKey: ["quality", "mine"],
    queryFn: () => apiGet<Quality[]>("/quality/mine"),
    refetchInterval: (query) => ratingRefetch(query.state.data),
  });
  const send = useMutation({
    mutationFn: () => apiPost<Quality>("/quality", { shift, photos, outlet: "", tanggal: "" } satisfies QualityUpload),
    onSuccess: (q) => {
      setPhotos([]);
      qc.invalidateQueries({ queryKey: ["quality"] });
      if (q.status === "ok") toast.success(`Nilai AI: ${q.keseluruhan ?? "-"} / 5 bintang`);
      else toast.error(q.error || "Penilaian AI gagal, coba nilai ulang");
    },
    onError: (e) => toast.error(errMsg(e, "Gagal mengunggah foto")),
  });
  const retry = useMutation({
    mutationFn: (id: string) => apiPost<Quality>(`/quality/${id}/nilai-ulang`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quality"] }),
    onError: (e) => toast.error(errMsg(e)),
  });
  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const room = MAX - photos.length;
      const out = await Promise.all(Array.from(files).slice(0, room).map(compress));
      setPhotos((p) => [...p, ...out]);
      if (files.length > room) toast.info(`Maksimal ${MAX} foto per shift`);
    } catch {
      toast.error("Foto tidak bisa dibaca, coba foto lain (JPG/PNG)");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  const results = mine.isError ? [] : mine.data ?? [];

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="foto-shift-card">
      <div className="flex items-center gap-2">
        <Camera className="size-4 text-amber-600" />
        <span className="text-sm font-bold text-slate-800">Foto gorengan & kebersihan · shift {shift}</span>
        <span className="ml-auto text-[11px] text-slate-500">dinilai AI, tidak wajib</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {photos.map((p, i) => (
          <div key={i} className="relative">
            <img src={p} alt={`Foto ${i + 1}`} className="size-16 rounded-lg object-cover ring-1 ring-slate-200" />
            <button type="button" aria-label="Hapus foto" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} data-testid={`foto-remove-${i}`}
              className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-slate-900 text-white">
              <X className="size-3" />
            </button>
          </div>
        ))}
        {photos.length < MAX && (
          <button type="button" onClick={() => input.current?.click()} disabled={busy} data-testid="foto-add"
            className="grid size-16 place-items-center rounded-lg border-2 border-dashed border-slate-300 text-slate-500 transition-colors hover:border-amber-500 hover:text-amber-700">
            {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
          </button>
        )}
        <input ref={input} type="file" accept="image/*" multiple className="hidden" data-testid="foto-input" onChange={(e) => pick(e.target.files)} />
      </div>
      {photos.length > 0 && (
        <Button className="mt-3 w-full bg-amber-600 font-bold hover:bg-amber-700" disabled={send.isPending} onClick={() => send.mutate()} data-testid="foto-submit">
          {send.isPending ? <><Loader2 className="animate-spin" /> AI sedang menilai… (±10 detik)</> : <><Sparkles /> Kirim {photos.length} foto & nilai</>}
        </Button>
      )}
      {results.length > 0 && (
        <div className="mt-4 space-y-4 border-t border-slate-100 pt-3" data-testid="foto-results">
          {results.map((q) => (
            <QualityResult key={q.id} q={q} onRetry={() => retry.mutate(q.id)} retrying={retry.isPending} />
          ))}
        </div>
      )}
    </div>
  );
}
