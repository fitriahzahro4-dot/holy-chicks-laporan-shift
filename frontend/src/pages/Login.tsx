import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Delete, Drumstick, Store, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";
import { errMsg } from "@/lib/format";
import { beginSession } from "@/lib/session";
import { useOutlets } from "@/lib/outlet";
import type { Me, Role } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function Login() {
  const [role, setRole] = useState<Role>("kasir");
  const [pin, setPin] = useState("");
  const [outlet, setOutlet] = useState(() => localStorage.getItem("mc_kasir_outlet") ?? "");
  const outlets = useOutlets();
  const nav = useNavigate();
  const qc = useQueryClient();
  const login = useMutation({
    mutationFn: () => apiPost<Me>("/auth/login", { pin, outlet: role === "kasir" ? outlet : "" }),
    onSuccess: (me) => {
      beginSession();
      qc.setQueryData(["me"], me);
      if (me.role === "kasir" && me.outlet) localStorage.setItem("mc_kasir_outlet", me.outlet);
      nav(me.role === "pemilik" ? "/pemilik" : "/kasir", { replace: true });
    },
    onError: (e) => {
      setPin("");
      toast.error(errMsg(e, "Gagal masuk"));
    },
  });
  const press = (d: string) => setPin((p) => (p.length < 8 ? p + d : p));
  const ready = pin.length >= 4 && (role === "pemilik" || !!outlet);

  return (
    <div className="relative flex min-h-svh items-center justify-center overflow-hidden p-4">
      <div className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full bg-amber-200/50 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 right-0 size-96 rounded-full bg-red-200/40 blur-3xl" />
      <div className="relative grid w-full max-w-4xl items-center gap-10 md:grid-cols-[1.1fr_1fr]">
        <div className="hidden md:block">
          <span className="grid size-14 place-items-center rounded-2xl bg-amber-600 text-white shadow-lg"><Drumstick className="size-7" /></span>
          <h1 className="mt-6 text-5xl font-extrabold leading-[1.05] tracking-tight text-slate-900">
            Laporan shift<br /><span className="text-amber-600">tanpa ribet.</span>
          </h1>
          <p className="mt-4 max-w-sm text-base leading-relaxed text-slate-600">
            Isi stok, sisa, QRIS dan pengeluaran. Omset dan jumlah setor dihitung otomatis, lalu tersimpan rapi ke Google Sheet.
          </p>
        </div>
        <div className="mx-auto w-full max-w-sm rounded-2xl border border-slate-200 bg-white/90 p-6 shadow-xl backdrop-blur" data-testid="login-card">
          <div className="mb-5 md:hidden">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Holy Chicks</h1>
            <p className="text-sm text-slate-600">Laporan shift</p>
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            {([["kasir", "Karyawan", UserRound], ["pemilik", "Pemilik", Store]] as const).map(([k, l, Icon]) => (
              <button key={k} type="button" data-testid={`role-${k}`} onClick={() => { setRole(k); setPin(""); }}
                className={cn("flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-sm font-bold transition-colors",
                  role === k ? "bg-white text-amber-700 shadow-sm" : "text-slate-500 hover:text-slate-800")}>
                <Icon className="size-4" /> {l}
              </button>
            ))}
          </div>
          {role === "kasir" && (
            <div className="mt-4 space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wider text-slate-600">Outlet hari ini</Label>
              <div className="grid grid-cols-3 gap-2" role="radiogroup">
                {outlets.map((o) => (
                  <button key={o.code} type="button" role="radio" aria-checked={outlet === o.code} onClick={() => setOutlet(o.code)}
                    data-testid={`login-outlet-${o.code.toLowerCase()}`}
                    className={cn("rounded-lg border px-2 py-2.5 text-sm font-bold transition-colors",
                      outlet === o.code ? "border-amber-600 bg-amber-600 text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:bg-amber-50")}>
                    {o.nama}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500">Masukkan PIN pribadimu, nama terisi otomatis.</p>
            </div>
          )}
          <div className="mt-5 flex justify-center gap-2.5" data-testid="pin-dots" aria-label={`${pin.length} digit PIN dimasukkan`}>
            {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
              <span key={i} className={cn("size-3.5 rounded-full border-2 transition-colors",
                i < pin.length ? "border-amber-600 bg-amber-600" : "border-slate-300")} />
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); if (ready) login.mutate(); }}>
            <input className="sr-only" aria-label="PIN" inputMode="numeric" value={pin} data-testid="login-pin-input"
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))} />
            <div className="mx-auto mt-5 grid max-w-[280px] grid-cols-3 gap-3">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <button key={d} type="button" aria-label={`Angka ${d}`} data-testid={`pin-key-${d}`} onClick={() => press(d)}
                  className="h-14 rounded-xl border border-slate-200 bg-white text-xl font-bold text-slate-800 shadow-sm transition-transform hover:bg-amber-50 active:scale-95">
                  {d}
                </button>
              ))}
              <button type="button" aria-label="Hapus angka" data-testid="pin-key-back" onClick={() => setPin((p) => p.slice(0, -1))}
                className="grid h-14 place-items-center rounded-xl text-slate-500 transition-transform hover:bg-slate-100 active:scale-95">
                <Delete />
              </button>
              <button type="button" aria-label="Angka 0" data-testid="pin-key-0" onClick={() => press("0")}
                className="h-14 rounded-xl border border-slate-200 bg-white text-xl font-bold text-slate-800 shadow-sm transition-transform hover:bg-amber-50 active:scale-95">
                0
              </button>
              <span />
            </div>
            <Button type="submit" disabled={!ready || login.isPending} data-testid="login-submit"
              className="mt-5 h-12 w-full bg-amber-600 text-base font-bold hover:bg-amber-700">
              {login.isPending ? "Memeriksa…" : "Masuk"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
