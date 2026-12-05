import { useState } from "react";
import { Lock, Minus, Plus, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { num, rp, tgl } from "@/lib/format";
import type { Carry, CorrectionRequest, PriceItem, ReportInput } from "@/lib/types";

const PRODUK_LABEL: Record<string, string> = {
  paket_a: "Paket A", paket_b: "Paket B", paket_c: "Paket C", sambal: "Sambal", nasi: "Nasi",
  kulit: "Kulit Crispy", ceker: "Ceker", usus: "Usus Crispy", kailan: "Kailan",
};

const toNum = (s: string) => {
  const v = parseFloat(s.replace(",", "."));
  return Number.isFinite(v) ? v : 0;
};

/** Put the previous shift's hand-over into the form; beras keeps whatever "beras masuk" was typed. */
export function withCarry(f: ReportInput, c: Carry | null, appliedBeras: number): ReportInput {
  if (!c) return { ...f, koreksi_usulan: null };
  const masuk = Math.max(0, f.stok_beras - appliedBeras);
  return {
    ...f,
    stok_ayam: [c.sisa_ayam, ...f.stok_ayam.slice(1)],
    stok_beras: c.sisa_beras + masuk,
    sisa_sebelumnya: { ...c.sisa_sekarang },
    sisa_dari: c.kasir,
    koreksi_usulan: null,
  };
}

function LockedValue({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2" data-testid={testId}>
      <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        <Lock className="size-3" /> {label}
      </div>
      <div className="font-mono text-lg font-bold text-slate-900">{value}</div>
    </div>
  );
}

export function CarryBanner({ c, expected }: { c: Carry; expected: boolean }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-testid="carry-banner">
      <Lock className="mt-0.5 size-4 shrink-0" />
      <div>
        Sisa diambil otomatis dari laporan <b>{tgl(c.tanggal, false)} · {c.shift}</b>{c.kasir && <> oleh <b>{c.kasir}</b></>} dan terkunci.
        <div className="mt-1 text-xs font-semibold text-amber-800" data-testid="carry-qris-jam">
          Jam QRIS terakhir shift {c.shift}: {c.qris_jam ? <span className="font-mono">{c.qris_jam}</span> : "tidak dicatat"}
        </div>
        {(c.transfers ?? []).map((t) => (
          <div key={t.id} className="mt-1 text-xs font-semibold text-blue-800" data-testid={`carry-transfer-${t.id}`}>
            {t.arah === "masuk" ? "+ Masuk dari" : "− Keluar ke"} {t.outlet_lain}:{" "}
            {[t.ayam ? `${num(t.ayam)} ayam` : "", t.beras ? `${num(t.beras)} L beras` : "",
              ...Object.entries(t.produk).map(([k, v]) => `${num(v)} ${PRODUK_LABEL[k] ?? k}`)].filter(Boolean).join(", ")}
          </div>
        ))}
        {!expected && <div className="mt-1 text-xs font-semibold text-red-700">Perhatian: ini bukan shift tepat sebelumnya — laporan shift sebelumnya belum masuk.</div>}
      </div>
    </div>
  );
}

export function LockedStock({ r, c, onChange }: { r: ReportInput; c: Carry; onChange: (r: ReportInput) => void }) {
  const extras = r.stok_ayam.slice(1);
  const setExtras = (xs: number[]) => onChange({ ...r, stok_ayam: [c.sisa_ayam, ...xs] });
  const berasMasuk = Math.max(0, r.stok_beras - c.sisa_beras);
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Stok ayam (ekor)</Label>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 font-mono text-base font-bold text-slate-700" data-testid="locked-sisa-ayam">
            <Lock className="size-3.5 text-slate-500" /> {num(c.sisa_ayam)}
            <span className="font-sans text-[11px] font-semibold text-slate-500">sisa lalu</span>
          </div>
          {extras.map((v, i) => (
            <div key={i} className="flex items-center gap-1">
              <span className="font-mono text-slate-400">+</span>
              <Input inputMode="decimal" aria-label={`Ayam masuk ${i + 1}`} data-testid={`input-ayam-masuk-${i}`}
                className="h-11 w-20 text-center font-mono text-base" placeholder="0" value={v ? String(v) : ""}
                onChange={(e) => setExtras(extras.map((x, j) => (j === i ? toNum(e.target.value) : x)))} />
              <Button type="button" variant="ghost" size="icon-xs" aria-label="Hapus angka" data-testid={`remove-ayam-masuk-${i}`}
                onClick={() => setExtras(extras.filter((_, j) => j !== i))}>
                <X />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" data-testid="add-ayam-masuk" onClick={() => setExtras([...extras, 0])}>
            <Plus /> ayam masuk
          </Button>
          <span className="ml-auto font-mono text-sm font-bold text-slate-900" data-testid="total-stok-ayam">
            = {num(r.stok_ayam.reduce((a, b) => a + b, 0))} ekor
          </span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <LockedValue label="Sisa beras lalu" value={num(c.sisa_beras)} testId="locked-sisa-beras" />
        <div className="space-y-1.5">
          <Label htmlFor="beras-masuk" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Beras masuk</Label>
          <Input id="beras-masuk" inputMode="decimal" placeholder="0" className="h-11 font-mono text-base" data-testid="input-beras-masuk"
            value={berasMasuk ? String(berasMasuk) : ""}
            onChange={(e) => onChange({ ...r, stok_beras: c.sisa_beras + toNum(e.target.value) })} />
        </div>
        <LockedValue label="Stok beras" value={num(r.stok_beras)} testId="total-stok-beras" />
      </div>
    </div>
  );
}

function CorrectionDialog({
  open, onOpenChange, c, produk, initial, onSave,
}: {
  open: boolean; onOpenChange: (o: boolean) => void; c: Carry; produk: PriceItem[];
  initial: CorrectionRequest | null | undefined; onSave: (k: CorrectionRequest) => void;
}) {
  const [k, setK] = useState<CorrectionRequest>(
    () => initial ?? { sisa_ayam: c.sisa_ayam, sisa_beras: c.sisa_beras, sisa_sebelumnya: { ...c.sisa_sekarang }, alasan: "" },
  );
  const step = (key: string, d: number) =>
    setK({ ...k, sisa_sebelumnya: { ...k.sisa_sebelumnya, [key]: Math.max(0, (k.sisa_sebelumnya[key] ?? 0) + d) } });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ajukan koreksi sisa</DialogTitle>
          <DialogDescription>
            Isi angka yang benar menurut kamu. Laporan tetap memakai angka terkunci sampai pemilik menyetujui.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="k-ayam" className="text-xs font-semibold text-slate-600">Sisa ayam diterima</Label>
              <Input id="k-ayam" inputMode="decimal" className="h-10 font-mono" data-testid="koreksi-sisa-ayam" value={String(k.sisa_ayam)}
                onChange={(e) => setK({ ...k, sisa_ayam: toNum(e.target.value) })} />
              <p className="text-[11px] text-slate-500">Terkunci: {num(c.sisa_ayam)}</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="k-beras" className="text-xs font-semibold text-slate-600">Sisa beras diterima</Label>
              <Input id="k-beras" inputMode="decimal" className="h-10 font-mono" data-testid="koreksi-sisa-beras" value={String(k.sisa_beras)}
                onChange={(e) => setK({ ...k, sisa_beras: toNum(e.target.value) })} />
              <p className="text-[11px] text-slate-500">Terkunci: {num(c.sisa_beras)}</p>
            </div>
          </div>
          <div className="space-y-1.5">
            {produk.map((p) => (
              <div key={p.key} className="flex items-center gap-2 text-sm">
                <span className="flex-1">{p.label} <span className="text-xs text-slate-500">(terkunci {num(c.sisa_sekarang[p.key] ?? 0)})</span></span>
                <Button type="button" variant="outline" size="icon-xs" aria-label={`Kurangi ${p.label}`} data-testid={`koreksi-${p.key}-minus`} onClick={() => step(p.key, -1)}><Minus /></Button>
                <span className="w-8 text-center font-mono font-bold" data-testid={`koreksi-${p.key}-value`}>{num(k.sisa_sebelumnya[p.key] ?? 0)}</span>
                <Button type="button" variant="outline" size="icon-xs" aria-label={`Tambah ${p.label}`} data-testid={`koreksi-${p.key}-plus`} onClick={() => step(p.key, 1)}><Plus /></Button>
              </div>
            ))}
          </div>
          <div className="space-y-1">
            <Label htmlFor="k-alasan" className="text-xs font-semibold text-slate-600">Alasan (wajib)</Label>
            <Textarea id="k-alasan" placeholder="mis. Paket A yang diserahkan cuma 8, bukan 9" data-testid="koreksi-alasan" value={k.alasan}
              onChange={(e) => setK({ ...k, alasan: e.target.value })} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="koreksi-cancel">Batal</Button>
          <Button disabled={k.alasan.trim().length < 3} data-testid="koreksi-save"
            onClick={() => { onSave({ ...k, alasan: k.alasan.trim() }); onOpenChange(false); }}>
            <Send /> Ajukan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LockedLeftovers({ r, c, produk, onChange }: { r: ReportInput; c: Carry; produk: PriceItem[]; onChange: (r: ReportInput) => void }) {
  const [open, setOpen] = useState(false);
  const items = produk.filter((p) => c.sisa_sekarang[p.key]);
  return (
    <div className="space-y-3">
      {items.length === 0 ? (
        <p className="text-sm text-slate-500" data-testid="locked-leftovers-empty">Shift lalu tidak menyerahkan sisa produk.</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2" data-testid="locked-leftovers">
          {items.map((p) => (
            <div key={p.key} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2" data-testid={`locked-prev-${p.key}`}>
              <Lock className="size-3.5 text-slate-400" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-800">{p.label}</div>
                <div className="font-mono text-xs text-slate-500">{rp(p.harga)}</div>
              </div>
              <span className="font-mono text-lg font-bold text-slate-900">{num(c.sisa_sekarang[p.key])}</span>
            </div>
          ))}
        </div>
      )}
      {r.koreksi_usulan ? (
        <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900" data-testid="koreksi-pending-note">
          <Send className="mt-0.5 size-4 shrink-0" />
          <div className="flex-1">
            Koreksi akan dikirim ke pemilik bersama laporan: <i>“{r.koreksi_usulan.alasan}”</i>
            <div className="mt-1 flex gap-3 text-xs font-semibold">
              <button type="button" className="underline" onClick={() => setOpen(true)} data-testid="koreksi-edit">Ubah</button>
              <button type="button" className="text-red-700 underline" onClick={() => onChange({ ...r, koreksi_usulan: null })} data-testid="koreksi-remove">Batalkan</button>
            </div>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} data-testid="open-koreksi">
          Angka tidak sesuai? Ajukan koreksi ke pemilik
        </Button>
      )}
      {open && (
        <CorrectionDialog open={open} onOpenChange={setOpen} c={c} produk={produk} initial={r.koreksi_usulan}
          onSave={(k) => onChange({ ...r, koreksi_usulan: k })} />
      )}
    </div>
  );
}
