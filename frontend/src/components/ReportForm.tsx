import { useEffect, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Calculator, Minus, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { apiPost } from "@/lib/api";
import { num, rp, tgl } from "@/lib/format";
import { CarryBanner, LockedLeftovers, LockedStock } from "@/components/CarryLocked";
import { useOutlets } from "@/lib/outlet";
import { ScanStruk, StrukChips } from "@/components/ScanStruk";
import type { Carry, PriceItem, ReportInput, Summary } from "@/lib/types";
import { cn } from "@/lib/utils";

export const EXPENSE_PRESETS = ["Gas", "Plastik", "Minyak", "Beras", "Gaji", "Makan", "Bonus", "Cashbon", "Galon", "Token", "Saos", "Ongkir", "Alat", "Air"];
const NOW_KEYS = ["paket_a", "paket_b", "paket_c", "sambal", "nasi", "kulit", "ceker"];

export const emptyReport = (today: string, kasir: string, outlet: string): ReportInput => ({
  outlet,
  tanggal: today,
  shift: "Pagi",
  kasir,
  sisa_dari: "",
  stok_ayam: [0],
  stok_beras: 0,
  sisa_ayam: 0,
  sisa_beras: 0,
  sisa_sebelumnya: {},
  sisa_sekarang: {},
  uang_kas_qty: 0,
  sambal4_qty: 0,
  kulit_extra_qty: 0,
  nasi_porsi_manual: null,
  qris: 0,
  qris_jam: "",
  pengeluaran: [],
  catatan: "",
});

const toNum = (s: string) => {
  const v = parseFloat(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(v) ? v : 0;
};

function NumField({
  id, label, value, onChange, money = false, hint,
}: { id: string; label: string; value: number; onChange: (v: number) => void; money?: boolean; hint?: string }) {
  const [text, setText] = useState(value ? String(value) : "");
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(value ? String(value) : "");
    }
  }, [value]);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-semibold uppercase tracking-wider text-slate-600">
        {label}
      </Label>
      <div className="relative">
        {money && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-slate-400">Rp</span>}
        <Input
          id={id}
          data-testid={`input-${id}`}
          inputMode="decimal"
          placeholder="0"
          className={cn("h-11 font-mono text-base", money && "pl-10")}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const v = toNum(e.target.value);
            last.current = v;
            onChange(v);
          }}
        />
      </div>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function Stepper({ id, label, price, value, onChange }: { id: string; label: string; price: number; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-slate-800">{label}</div>
        <div className="font-mono text-xs text-slate-500">{rp(price)}</div>
      </div>
      <Button type="button" variant="outline" size="icon-sm" aria-label={`Kurangi ${label}`} data-testid={`${id}-minus`}
        onClick={() => onChange(Math.max(0, value - 1))}>
        <Minus />
      </Button>
      <Input
        data-testid={`input-${id}`}
        inputMode="numeric"
        aria-label={label}
        className="h-10 w-16 text-center font-mono text-base"
        value={value ? String(value) : ""}
        placeholder="0"
        onChange={(e) => onChange(toNum(e.target.value))}
      />
      <Button type="button" variant="outline" size="icon-sm" aria-label={`Tambah ${label}`} data-testid={`${id}-plus`}
        onClick={() => onChange(value + 1)}>
        <Plus />
      </Button>
    </div>
  );
}

function Section({ n, title, desc, children }: { n: number; title: string; desc?: string; children: ReactNode }) {
  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <span className="grid size-6 place-items-center rounded-full bg-amber-100 font-mono text-xs font-bold text-amber-800">{n}</span>
          {title}
        </CardTitle>
        {desc && <CardDescription>{desc}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  );
}

export function RincianList({ s }: { s: Summary }) {
  const strong = new Set(["omset", "setor"]);
  return (
    <ul className="divide-y divide-slate-100" data-testid="rincian-list">
      {s.rincian.map((r) => (
        <li key={r.key} className={cn("py-2.5", strong.has(r.key) && "rounded-md bg-amber-50 px-2")} data-testid={`rincian-${r.key}`}>
          <div className="flex items-baseline justify-between gap-3">
            <span className={cn("text-sm", strong.has(r.key) ? "font-bold text-slate-900" : "text-slate-700")}>{r.label}</span>
            <span className={cn("font-mono text-sm font-bold", r.nilai < 0 ? "text-red-600" : "text-slate-900")}>{rp(r.nilai)}</span>
          </div>
          <div className="mt-0.5 font-mono text-[11px] leading-snug text-amber-900/80">{r.rumus}</div>
        </li>
      ))}
    </ul>
  );
}

function Flash({ value, className, testId }: { value: number; className?: string; testId: string }) {
  return (
    <span key={Math.round(value)} data-testid={testId} className={cn("inline-block animate-flash font-mono font-bold tracking-tight", className)}>
      {rp(value)}
    </span>
  );
}

interface Props {
  value: ReportInput;
  onChange: (r: ReportInput) => void;
  produk: PriceItem[];
  canEditDate: boolean;
  onSubmit: () => void;
  submitting: boolean;
  submitLabel: string;
  extraActions?: ReactNode;
  /** When set, the previous shift's hand-over is locked (kasir mode). */
  carry?: Carry | null;
  carryExpected?: boolean;
}

export default function ReportForm({ value: r, onChange, produk, canEditDate, onSubmit, submitting, submitLabel, carry, carryExpected = true, extraActions }: Props) {
  const set = <K extends keyof ReportInput>(k: K, v: ReportInput[K]) => onChange({ ...r, [k]: v });
  const [deferred, setDeferred] = useState(r);
  useEffect(() => {
    const t = setTimeout(() => setDeferred(r), 250);
    return () => clearTimeout(t);
  }, [r]);
  const preview = useQuery({
    queryKey: ["preview", deferred],
    queryFn: () => apiPost<Summary>("/reports/preview", deferred),
    placeholderData: keepPreviousData,
  });
  const s = preview.data;
  const outlets = useOutlets();
  const [customExp, setCustomExp] = useState("");
  const nowProducts = produk.filter((p) => NOW_KEYS.includes(p.key));
  const addExpense = (nama: string) => set("pengeluaran", [...r.pengeluaran, { nama, jumlah: 0 }]);

  return (
    <form
      className="mx-auto max-w-2xl space-y-5 px-4 pb-40 pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      data-testid="report-form"
    >
      <Section n={1} title="Info Shift">
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Outlet</Label>
            <div className="grid h-11 grid-cols-3 rounded-lg border border-slate-300 bg-slate-50 p-1" role="radiogroup">
              {outlets.map((o) => (
                <button key={o.code} type="button" role="radio" aria-checked={r.outlet === o.code} data-testid={`form-outlet-${o.code.toLowerCase()}`}
                  disabled={!canEditDate} onClick={() => set("outlet", o.code)}
                  className={cn("rounded-md text-sm font-semibold transition-colors disabled:cursor-not-allowed",
                    r.outlet === o.code ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 enabled:hover:text-slate-900 disabled:opacity-50")}>
                  {o.nama}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tanggal" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Tanggal</Label>
            <Input id="tanggal" type="date" className="h-11" data-testid="input-tanggal" disabled={!canEditDate}
              value={r.tanggal ?? ""} onChange={(e) => set("tanggal", e.target.value || null)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Shift</Label>
            <div className="grid h-11 grid-cols-2 rounded-lg border border-slate-300 bg-slate-50 p-1" role="radiogroup">
              {(["Pagi", "Malam"] as const).map((sh) => (
                <button key={sh} type="button" role="radio" aria-checked={r.shift === sh} data-testid={`shift-${sh.toLowerCase()}`}
                  onClick={() => set("shift", sh)}
                  className={cn("rounded-md text-sm font-semibold transition-colors",
                    r.shift === sh ? "bg-amber-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900")}>
                  {sh}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="kasir" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Nama kasir</Label>
            <Input id="kasir" className="h-11" data-testid="input-kasir" value={r.kasir} disabled={!canEditDate} onChange={(e) => set("kasir", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sisa-dari" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Sisa dari kasir</Label>
            <Input id="sisa-dari" className="h-11" placeholder="mis. Ipan" data-testid="input-sisa-dari" value={r.sisa_dari}
              disabled={!!carry} onChange={(e) => set("sisa_dari", e.target.value)} />
          </div>
        </div>
      </Section>

      {carry && <CarryBanner c={carry} expected={carryExpected} />}
      {carry ? (
        <Section n={2} title="Stok Ayam & Beras" desc="Sisa dari shift lalu terkunci. Tambahkan ayam & beras yang baru masuk.">
          <LockedStock r={r} c={carry} onChange={onChange} />
          <div className="grid grid-cols-2 gap-3">
            <NumField id="sisa-ayam" label="Sisa ayam akhir shift" value={r.sisa_ayam} onChange={(v) => set("sisa_ayam", v)} />
            <NumField id="sisa-beras" label="Sisa beras akhir shift" value={r.sisa_beras} onChange={(v) => set("sisa_beras", v)} />
          </div>
        </Section>
      ) : (
      <Section n={2} title="Stok Ayam & Beras" desc="Stok ayam bisa diisi beberapa angka (mis. 8 + 5 + 3), otomatis dijumlah.">
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Stok ayam (ekor)</Label>
          <div className="flex flex-wrap items-center gap-2">
            {r.stok_ayam.map((v, i) => (
              <div key={i} className="flex items-center gap-1">
                {i > 0 && <span className="font-mono text-slate-400">+</span>}
                <Input inputMode="decimal" aria-label={`Stok ayam ${i + 1}`} data-testid={`input-stok-ayam-${i}`}
                  className="h-11 w-20 text-center font-mono text-base" placeholder="0" value={v ? String(v) : ""}
                  onChange={(e) => set("stok_ayam", r.stok_ayam.map((x, j) => (j === i ? toNum(e.target.value) : x)))} />
                {r.stok_ayam.length > 1 && (
                  <Button type="button" variant="ghost" size="icon-xs" aria-label="Hapus angka" data-testid={`remove-stok-ayam-${i}`}
                    onClick={() => set("stok_ayam", r.stok_ayam.filter((_, j) => j !== i))}>
                    <X />
                  </Button>
                )}
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" data-testid="add-stok-ayam" onClick={() => set("stok_ayam", [...r.stok_ayam, 0])}>
              <Plus /> angka
            </Button>
            <span className="ml-auto font-mono text-sm font-bold text-slate-900" data-testid="total-stok-ayam">
              = {num(r.stok_ayam.reduce((a, b) => a + b, 0))} ekor
            </span>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <NumField id="sisa-ayam" label="Sisa ayam" value={r.sisa_ayam} onChange={(v) => set("sisa_ayam", v)} />
          <NumField id="stok-beras" label="Stok beras" value={r.stok_beras} onChange={(v) => set("stok_beras", v)} />
          <NumField id="sisa-beras" label="Sisa beras" value={r.sisa_beras} onChange={(v) => set("sisa_beras", v)} />
        </div>
      </Section>
      )}

      <Section n={3} title="Sisa Shift Sebelumnya" desc="Barang sisa yang diterima dari shift sebelumnya (dihitung ke omset).">
        {carry ? (
          <LockedLeftovers r={r} c={carry} produk={produk} onChange={onChange} />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {produk.map((p) => (
              <Stepper key={p.key} id={`prev-${p.key}`} label={p.label} price={p.harga} value={r.sisa_sebelumnya[p.key] ?? 0}
                onChange={(v) => set("sisa_sebelumnya", { ...r.sisa_sebelumnya, [p.key]: v })} />
            ))}
          </div>
        )}
      </Section>

      <Section n={4} title="Pendapatan Lain">
        <div className="grid grid-cols-3 gap-3">
          <NumField id="uang-kas" label="Uang kas (unit)" value={r.uang_kas_qty} onChange={(v) => set("uang_kas_qty", v)} />
          <NumField id="sambal4" label="Sambal 4 rasa" value={r.sambal4_qty} onChange={(v) => set("sambal4_qty", v)} />
          <NumField id="kulit-extra" label="Kulit crispy" value={r.kulit_extra_qty} onChange={(v) => set("kulit_extra_qty", v)} />
        </div>
        <div className="flex items-end gap-3">
          <div className="flex-1">
            <NumField id="nasi-manual" label="Porsi nasi (opsional)" value={r.nasi_porsi_manual ?? 0}
              hint="Kosongkan agar dihitung otomatis dari beras terpakai."
              onChange={(v) => set("nasi_porsi_manual", v ? v : null)} />
          </div>
          {canEditDate && (
            <div className="flex-1">
              <NumField id="ayam-manual" label="Ayam terjual (opsional)" value={r.ayam_terjual_manual ?? 0}
                hint="Hanya pemilik. Kosongkan agar dihitung dari stok - sisa."
                onChange={(v) => set("ayam_terjual_manual", v ? v : null)} />
            </div>
          )}
        </div>
      </Section>

      <Section n={5} title="Sisa Shift Sekarang" desc="Barang yang tersisa di akhir shift ini (mengurangi setoran).">
        <div className="grid gap-2 sm:grid-cols-2">
          {nowProducts.map((p) => (
            <Stepper key={p.key} id={`now-${p.key}`} label={p.label} price={p.harga} value={r.sisa_sekarang[p.key] ?? 0}
              onChange={(v) => set("sisa_sekarang", { ...r.sisa_sekarang, [p.key]: v })} />
          ))}
        </div>
      </Section>

      <Section n={6} title="QRIS">
        <div className="grid grid-cols-[2fr_1fr] gap-3">
          <NumField id="qris" label="Total QRIS" money value={r.qris} onChange={(v) => set("qris", v)} />
          <div className="space-y-1.5">
            <Label htmlFor="qris-jam" className="text-xs font-semibold uppercase tracking-wider text-slate-600">Jam</Label>
            <Input id="qris-jam" type="time" className="h-11 font-mono" data-testid="input-qris-jam" value={r.qris_jam}
              onChange={(e) => set("qris_jam", e.target.value)} />
          </div>
        </div>
        {carry && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600" data-testid="qris-prev-jam">
            Shift sebelumnya ({tgl(carry.tanggal, false)} · {carry.shift}): QRIS terakhir jam{" "}
            <b className="font-mono text-slate-900">{carry.qris_jam || "—"}</b>
            {carry.qris > 0 && <> · total {rp(carry.qris)}</>}. Hitung QRIS shift ini setelah jam tersebut.
          </p>
        )}
      </Section>

      <Section n={7} title="Pengeluaran" desc="Tambah item sebanyak yang perlu, atau scan struk belanja.">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-2.5">
          <ScanStruk outlet={r.outlet} onItems={(rows) => set("pengeluaran", [...r.pengeluaran, ...rows])} />
          <span className="text-xs text-slate-600">AI membaca tiap barang jadi baris pengeluaran. Masih bisa diubah sebelum simpan.</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {EXPENSE_PRESETS.map((p) => (
            <button key={p} type="button" data-testid={`preset-expense-${p.toLowerCase()}`} onClick={() => addExpense(p)}
              className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 active:scale-95">
              + {p}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Input placeholder="Nama pengeluaran lain…" className="h-10" value={customExp} data-testid="input-custom-expense"
            onChange={(e) => setCustomExp(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (customExp.trim()) { addExpense(customExp.trim()); setCustomExp(""); }
              }
            }} />
          <Button type="button" variant="outline" data-testid="add-custom-expense"
            onClick={() => { addExpense(customExp.trim() || "Lain-lain"); setCustomExp(""); }}>
            <Plus /> Tambah
          </Button>
        </div>
        {r.pengeluaran.length === 0 && <p className="text-sm text-slate-500" data-testid="expense-empty">Belum ada pengeluaran.</p>}
        <div className="space-y-2">
          {r.pengeluaran.map((e, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 animate-rise" data-testid={`expense-row-${i}`}>
              <Input aria-label="Nama pengeluaran" className="h-11" value={e.nama} data-testid={`expense-name-${i}`}
                onChange={(ev) => set("pengeluaran", r.pengeluaran.map((x, j) => (j === i ? { ...x, nama: ev.target.value } : x)))} />
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-slate-400">Rp</span>
                <Input aria-label="Jumlah" inputMode="numeric" className="h-11 pl-10 font-mono" placeholder="0" data-testid={`expense-amount-${i}`}
                  value={e.jumlah ? String(e.jumlah) : ""}
                  onChange={(ev) => set("pengeluaran", r.pengeluaran.map((x, j) => (j === i ? { ...x, jumlah: toNum(ev.target.value) } : x)))} />
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label="Hapus pengeluaran" data-testid={`expense-remove-${i}`}
                onClick={() => set("pengeluaran", r.pengeluaran.filter((_, j) => j !== i))}>
                <Trash2 className="text-red-600" />
              </Button>
              {e.struk_id && <div className="col-span-3 -mt-1"><StrukChips e={e} testid={`expense-struk-${i}`} /></div>}
            </div>
          ))}
        </div>
      </Section>

      <Section n={8} title="Catatan">
        <Textarea placeholder="Catatan untuk pemilik (opsional)" value={r.catatan} data-testid="input-catatan"
          onChange={(e) => set("catatan", e.target.value)} />
      </Section>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-slate-900/95 text-white shadow-2xl backdrop-blur-md" data-testid="sticky-summary">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <div className="grid flex-1 grid-cols-3 gap-2 text-xs">
            <div>
              <div className="font-semibold uppercase tracking-wider text-slate-400">Omset</div>
              <Flash value={s?.omset ?? 0} className="text-sm text-amber-400" testId="sticky-omset" />
            </div>
            <div>
              <div className="font-semibold uppercase tracking-wider text-slate-400">Biaya</div>
              <Flash value={s?.total_pengeluaran ?? 0} className="text-sm text-slate-100" testId="sticky-pengeluaran" />
            </div>
            <div>
              <div className="font-semibold uppercase tracking-wider text-slate-400">Disetor</div>
              <Flash value={s?.jumlah_disetor ?? 0} testId="sticky-jumlah-disetor"
                className={cn("text-base", (s?.jumlah_disetor ?? 0) < 0 ? "text-red-400" : "text-green-400")} />
            </div>
          </div>
          <Sheet>
            <SheetTrigger render={<Button type="button" variant="secondary" size="icon" aria-label="Lihat rincian hitungan" data-testid="open-rincian" />}>
              <Calculator />
            </SheetTrigger>
            <SheetContent side="bottom" className="max-h-[85svh] overflow-y-auto">
              <SheetHeader>
                <SheetTitle>Rincian hitungan</SheetTitle>
              </SheetHeader>
              <div className="px-4 pb-6">{s ? <RincianList s={s} /> : <p className="text-sm text-slate-500">Menghitung…</p>}</div>
            </SheetContent>
          </Sheet>
          {extraActions}
          <Button type="submit" disabled={submitting} className="h-11 bg-amber-600 px-5 font-bold hover:bg-amber-700" data-testid="submit-report">
            {submitting ? "Menyimpan…" : submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}

export function ShiftSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const LABELS: Record<string, string> = { all: "Semua shift", Pagi: "Pagi", Malam: "Malam" };
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-10 w-full" data-testid="filter-shift">
        <SelectValue>{(v) => LABELS[v as string]}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {Object.entries(LABELS).map(([k, l]) => (
          <SelectItem key={k} value={k} data-testid={`filter-shift-${k}`}>{l}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
