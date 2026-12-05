import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import Login from "@/pages/Login";
import Kasir from "@/pages/Kasir";
import Dashboard from "@/pages/Dashboard";
import Riwayat from "@/pages/Riwayat";
import CekData from "@/pages/CekData";
import CekStruk from "@/pages/CekStruk";
import Pengaturan from "@/pages/Pengaturan";
import OwnerReportEditor from "@/pages/OwnerReportEditor";
import Evaluasi from "@/pages/Evaluasi";
import PindahStok from "@/pages/PindahStok";
import Kualitas from "@/pages/Kualitas";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/kasir" element={<Kasir />} />
        <Route path="/pemilik" element={<Dashboard />} />
        <Route path="/pemilik/riwayat" element={<Riwayat />} />
        <Route path="/pemilik/cek-data" element={<CekData />} />
        <Route path="/pemilik/cek-struk" element={<CekStruk />} />
        <Route path="/pemilik/evaluasi" element={<Evaluasi />} />
        <Route path="/pemilik/kualitas" element={<Kualitas />} />
        <Route path="/pemilik/pindah-stok" element={<PindahStok />} />
        <Route path="/pemilik/pengaturan" element={<Pengaturan />} />
        <Route path="/pemilik/laporan-baru" element={<OwnerReportEditor />} />
        <Route path="/pemilik/laporan/:id" element={<OwnerReportEditor />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster richColors />
    </>
  );
}
