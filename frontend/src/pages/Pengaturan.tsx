import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DownloadCloud, KeyRound, Plus, Tags, Users } from "lucide-react";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import { SyncCard } from "@/pages/Dashboard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { Checkbox } from "@/components/ui/checkbox";
import { errMsg } from "@/lib/format";
import { useSettings } from "@/lib/hooks";
import type { Employee, ImportResult, OkResponse, Settings } from "@/lib/types";

const RULE_LABEL: Record<string, string> = {
  porsi_per_liter: "Porsi nasi per liter beras",
  paket_a_per_ayam: "Paket A per ekor ayam",
  paket_b_per_ayam: "Paket B per ekor ayam",
  paket_c_per_ayam: "Paket C per ekor ayam",
  persen_bagi: "Persen bagian (%)",
};

function PriceForm({ s }: { s: Settings }) {
  const [harga, setHarga] = useState<Record<string, number>>(s.harga);
  const [aturan, setAturan] = useState<Record<string, number>>(s.aturan);
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: () => apiPut<Settings>("/settings", { harga, aturan }),
    onSuccess: (d) => {
      qc.setQueryData(["settings"], d);
      toast.success("Harga disimpan. Berlaku untuk laporan baru.");
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const field = (k: string, label: string, v: number, on: (n: number) => void, money: boolean) => (
    <div key={k} className="space-y-1">
      <Label htmlFor={`price-${k}`} className="text-xs font-semibold text-slate-600">{label}</Label>
      <div className="relative">
        {money && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-400">Rp</span>}
        <Input id={`price-${k}`} inputMode="numeric" className={money ? "h-10 pl-10 font-mono" : "h-10 font-mono"} data-testid={`price-${k}`}
          value={String(v ?? 0)} onChange={(e) => on(Number(e.target.value.replace(/\D/g, "")) || 0)} />
      </div>
    </div>
  );
  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Tags className="size-4 text-amber-600" /> Harga menu</CardTitle>
        <CardDescription>Perubahan berlaku untuk laporan baru. Laporan lama tetap memakai harga saat dibuat.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Object.keys(s.harga).map((k) => field(k, s.labels[k] ?? k, harga[k], (n) => setHarga({ ...harga, [k]: n }), true))}
        </div>
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">Aturan hitung</h4>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Object.keys(s.aturan).map((k) => field(`rule-${k}`, RULE_LABEL[k] ?? k, aturan[k], (n) => setAturan({ ...aturan, [k]: n }), false))}
          </div>
        </div>
        <Button onClick={() => save.mutate()} disabled={save.isPending} data-testid="save-prices-button">Simpan harga</Button>
      </CardContent>
    </Card>
  );
}

function EmployeeRow({ e }: { e: Employee }) {
  const qc = useQueryClient();
  const [nama, setNama] = useState(e.nama);
  const [pin, setPin] = useState("");
  const [aktif, setAktif] = useState(e.aktif);
  const dirty = nama.trim() !== e.nama || aktif !== e.aktif || pin.length > 0;
  const save = useMutation({
    mutationFn: () => apiPut<Employee>(`/employees/${e.id}`, { nama: nama.trim(), aktif, ...(pin ? { pin } : {}) }),
    onSuccess: (d) => {
      toast.success(`${d.nama} disimpan${pin ? " · PIN baru aktif" : ""}`);
      setPin("");
      qc.invalidateQueries({ queryKey: ["employees"] });
    },
    onError: (err) => toast.error(errMsg(err, "Gagal menyimpan")),
  });
  return (
    <div className="grid grid-cols-[1fr_92px_auto_auto] items-center gap-2" data-testid={`employee-row-${e.id}`}>
      <Input aria-label="Nama karyawan" className="h-10" value={nama} onChange={(ev) => setNama(ev.target.value)} data-testid={`employee-name-${e.id}`} />
      <Input aria-label="PIN baru" type="password" inputMode="numeric" placeholder="PIN baru" className="h-10 font-mono"
        value={pin} onChange={(ev) => setPin(ev.target.value.replace(/\D/g, "").slice(0, 8))} data-testid={`employee-pin-${e.id}`} />
      <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
        <Checkbox checked={aktif} onCheckedChange={(v) => setAktif(!!v)} data-testid={`employee-aktif-${e.id}`} /> Aktif
      </label>
      <Button size="sm" variant="outline" disabled={!dirty || (pin.length > 0 && pin.length < 4) || save.isPending}
        onClick={() => save.mutate()} data-testid={`employee-save-${e.id}`}>
        Simpan
      </Button>
    </div>
  );
}

function EmployeesCard() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["employees"], queryFn: () => apiGet<Employee[]>("/employees") });
  const [nama, setNama] = useState("");
  const [pin, setPin] = useState("");
  const add = useMutation({
    mutationFn: () => apiPost<Employee>("/employees", { nama: nama.trim(), pin }),
    onSuccess: (d) => {
      toast.success(`${d.nama} ditambahkan`);
      setNama("");
      setPin("");
      qc.invalidateQueries({ queryKey: ["employees"] });
    },
    onError: (err) => toast.error(errMsg(err, "Gagal menambah")),
  });
  return (
    <Card className="shadow-sm" data-testid="employees-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Users className="size-4 text-amber-600" /> Karyawan & PIN</CardTitle>
        <CardDescription>Setiap karyawan punya PIN sendiri dan memilih outlet saat masuk. Kosongkan PIN baru jika tidak diganti.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {(list.isError ? [] : list.data ?? []).map((e) => <EmployeeRow key={e.id} e={e} />)}
        <div className="grid grid-cols-[1fr_92px_auto] items-center gap-2 border-t border-slate-100 pt-3">
          <Input placeholder="Nama karyawan baru" className="h-10" value={nama} onChange={(e) => setNama(e.target.value)} data-testid="new-employee-name" />
          <Input placeholder="PIN" type="password" inputMode="numeric" className="h-10 font-mono" value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))} data-testid="new-employee-pin" />
          <Button size="sm" disabled={!nama.trim() || pin.length < 4 || add.isPending} onClick={() => add.mutate()} data-testid="new-employee-add">
            <Plus /> Tambah
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function PinForm() {
  const [pin, setPin] = useState("");
  const save = useMutation({
    mutationFn: () => apiPut<OkResponse>("/settings/pin", { pin }),
    onSuccess: (r) => {
      toast.success(r.message);
      setPin("");
    },
    onError: (e) => toast.error(errMsg(e, "PIN harus 4–8 angka")),
  });
  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><KeyRound className="size-4 text-amber-600" /> PIN pemilik</CardTitle>
        <CardDescription>4–8 angka, tidak boleh sama dengan PIN karyawan.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1">
            <Label htmlFor="pin-pemilik" className="text-xs font-semibold text-slate-600">PIN pemilik baru</Label>
            <Input id="pin-pemilik" type="password" inputMode="numeric" className="h-10 font-mono" data-testid="pin-input-pemilik"
              value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))} />
          </div>
          <Button variant="outline" disabled={pin.length < 4 || save.isPending} onClick={() => save.mutate()} data-testid="pin-save-pemilik">
            Simpan
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ImportCard() {
  const qc = useQueryClient();
  const imp = useMutation({
    mutationFn: () => apiPost<ImportResult>("/import"),
    onSuccess: (r) => {
      toast.success(r.inserted ? `${r.inserted} laporan baru diimpor (${r.flagged} perlu dicek)` : "Tidak ada blok baru di sheet lama");
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["sync"] });
    },
    onError: (e) => toast.error(errMsg(e, "Impor gagal")),
  });
  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><DownloadCloud className="size-4 text-amber-600" /> Impor dari tab lama</CardTitle>
        <CardDescription>Membaca blok baru dari tab HC SDG, HC PDW, dan HC CIBIRU ke outlet masing-masing. Tab lama hanya dibaca, tidak diubah.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" onClick={() => imp.mutate()} disabled={imp.isPending} data-testid="import-button">
          {imp.isPending ? "Membaca sheet…" : "Impor blok baru"}
        </Button>
      </CardContent>
    </Card>
  );
}

export default function Pengaturan() {
  const s = useSettings();
  return (
    <AppShell role="pemilik">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Pengaturan</h1>
          <EmployeesCard />
          {s.data ? <PriceForm s={s.data} /> : <p className="text-sm text-slate-500">Memuat harga…</p>}
        </div>
        <div className="space-y-6 lg:pt-14">
          <SyncCard />
          <ImportCard />
          <PinForm />
        </div>
      </div>
    </AppShell>
  );
}
