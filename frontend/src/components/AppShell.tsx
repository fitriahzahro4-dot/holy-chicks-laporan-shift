import type { ReactNode } from "react";
import { Link, NavLink, Navigate, useLocation } from "react-router-dom";
import { ArrowLeftRight, Drumstick, LayoutDashboard, ListChecks, LogOut, NotebookPen, ReceiptText, Scale, Settings2, Sparkles, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/hooks";
import { usePendingTransfers } from "@/components/AjukanPindah";
import { useOutletFilter, useOutlets } from "@/lib/outlet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { endSession } from "@/lib/session";
import type { Role } from "@/lib/types";
import { cn } from "@/lib/utils";

const OWNER_NAV = [
  { to: "/pemilik", label: "Dashboard", icon: LayoutDashboard, end: true, id: "dashboard" },
  { to: "/pemilik/riwayat", label: "Riwayat", icon: ListChecks, end: false, id: "riwayat" },
  { to: "/pemilik/cek-data", label: "Perlu Dicek", icon: TriangleAlert, end: false, id: "cek-data" },
  { to: "/pemilik/cek-struk", label: "Cek Struk", icon: ReceiptText, end: false, id: "cek-struk" },
  { to: "/pemilik/evaluasi", label: "Evaluasi Stok", icon: Scale, end: false, id: "evaluasi" },
  { to: "/pemilik/kualitas", label: "Kualitas", icon: Sparkles, end: false, id: "kualitas" },
  { to: "/pemilik/pindah-stok", label: "Pindah Stok", icon: ArrowLeftRight, end: false, id: "pindah-stok" },
  { to: "/pemilik/laporan-baru", label: "Laporan Baru", icon: NotebookPen, end: false, id: "laporan-baru" },
  { to: "/pemilik/pengaturan", label: "Pengaturan", icon: Settings2, end: false, id: "pengaturan" },
];

export default function AppShell({ role, children }: { role: Role; children: ReactNode }) {
  const me = useMe();
  const loc = useLocation();
  const outlets = useOutlets();
  const [filter, setFilter] = useOutletFilter();
  const pending = usePendingTransfers(role === "pemilik").data?.length ?? 0;
  const badge = (id: string, pre: string) =>
    id === "pindah-stok" && pending > 0 ? (
      <span className="rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-5 text-white" data-testid={`${pre}-${id}-badge`}>{pending}</span>
    ) : null;
  const labels: Record<string, string> = { all: "Semua outlet", ...Object.fromEntries(outlets.map((o) => [o.code, o.nama])) };

  if (me.isError) return <Navigate to="/" replace state={{ from: loc.pathname }} />;
  if (me.data && me.data.role !== role) return <Navigate to={me.data.role === "pemilik" ? "/pemilik" : "/kasir"} replace />;

  return (
    <div className="min-h-svh">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link to={role === "pemilik" ? "/pemilik" : "/kasir"} className="flex items-center gap-2" data-testid="nav-brand">
            <span className="grid size-9 place-items-center rounded-xl bg-amber-600 text-white shadow-sm">
              <Drumstick className="size-5" />
            </span>
            <span className="whitespace-nowrap leading-tight">
              <span className="block text-sm font-extrabold tracking-tight text-slate-900">Holy Chicks</span>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {role === "pemilik" ? "Mode Pemilik" : "Laporan Shift"}
              </span>
            </span>
          </Link>
          {role === "pemilik" && (
            <nav className="ml-2 hidden items-center gap-0.5 2xl:flex">
              {OWNER_NAV.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  data-testid={`nav-${n.id}`}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-sm font-semibold transition-colors",
                      isActive ? "bg-amber-50 text-amber-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                    )
                  }
                >
                  <n.icon className="size-4" />
                  {n.label}
{badge(n.id, "nav")}
                </NavLink>
              ))}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-2">
            {role === "pemilik" ? (
              <Select value={filter} onValueChange={setFilter}>
                <SelectTrigger className="h-9 w-36 border-amber-300 bg-amber-50 font-semibold text-amber-900" data-testid="outlet-switcher">
                  <SelectValue>{(v) => labels[v as string] ?? "Semua outlet"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(labels).map(([k, l]) => (
                    <SelectItem key={k} value={k} data-testid={`outlet-option-${k.toLowerCase()}`}>{l}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              me.data?.outlet_nama && (
                <span className="rounded-full bg-slate-900 px-2.5 py-1 text-xs font-bold text-white" data-testid="nav-outlet">{me.data.outlet_nama}</span>
              )
            )}
            <span className="hidden text-sm text-slate-600 sm:inline" data-testid="nav-user-name">
              {me.data?.nama}
            </span>
            <Button variant="outline" size="sm" onClick={() => endSession("/")} data-testid="logout-button">
              <LogOut className="size-4" /> Keluar
            </Button>
          </div>
        </div>
        {role === "pemilik" && (
          <nav className="flex gap-1 overflow-x-auto border-t border-slate-100 px-2 py-1.5 2xl:hidden">
            {OWNER_NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                data-testid={`mnav-${n.id}`}
                className={({ isActive }) =>
                  cn(
                    "flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold",
                    isActive ? "bg-amber-50 text-amber-800" : "text-slate-600",
                  )
                }
              >
                <n.icon className="size-3.5" />
                {n.label}
{badge(n.id, "mnav")}
              </NavLink>
            ))}
          </nav>
        )}
      </header>
      {/* No transform/animation here: it would turn the form's fixed summary bar into an in-flow element. */}
      <main>{children}</main>
    </div>
  );
}
