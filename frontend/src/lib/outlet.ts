import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import type { Outlet } from "@/lib/types";

// Owner-side outlet filter, shared by every owner page and remembered on this device.
const KEY = "mc_outlet_filter";
const listeners = new Set<() => void>();

export const getOutletFilter = () => localStorage.getItem(KEY) ?? "all";

export function setOutletFilter(v: string) {
  localStorage.setItem(KEY, v);
  listeners.forEach((l) => l());
}

export function useOutletFilter(): [string, (v: string) => void] {
  const v = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getOutletFilter,
  );
  return [v, setOutletFilter];
}

export const FALLBACK_OUTLETS: Outlet[] = [
  { code: "SDG", nama: "HC SDG" },
  { code: "PDW", nama: "HC PDW" },
  { code: "CBR", nama: "HC Cibiru" },
];

export const useOutlets = () => {
  const q = useQuery({ queryKey: ["outlets"], queryFn: () => apiGet<Outlet[]>("/outlets"), staleTime: Infinity });
  return q.isError || !q.data ? FALLBACK_OUTLETS : q.data;
};

export const outletParam = (v: string) => (v && v !== "all" ? `outlet=${v}` : "");
