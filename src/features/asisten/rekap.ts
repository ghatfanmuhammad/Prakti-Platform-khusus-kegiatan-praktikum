import type { Praktikan, Presensi } from '../../types';
import type { PengajuanIzin } from '../../services/izinService';

export type StatusRekap = 'tepat_waktu' | 'terlambat' | 'izin' | 'belum' | 'diproses';
export const LABEL_REKAP: Record<StatusRekap, string> = { tepat_waktu: 'Tepat waktu', terlambat: 'Terlambat', izin: 'Izin', belum: 'Belum hadir', diproses: 'Menunggu klasifikasi server' };
// A permission is never converted into an attendance row. Approved permission takes display priority.
export function barisRekap(sesiId: string, peserta: Praktikan[], presensi: Presensi[], izin: PengajuanIzin[]) {
  const hadir = new Map(presensi.filter(p => p.sesiId === sesiId).map(p => [p.praktikanId, p]));
  const diizinkan = new Set(izin.filter(i => i.sesiId === sesiId && i.status === 'Disetujui').map(i => i.praktikanId));
  return peserta.map(p => {
    const catatan = hadir.get(p.id);
    const status: StatusRekap = diizinkan.has(p.id) ? 'izin' : catatan ? catatan.statusWaktu ?? 'diproses' : 'belum';
    return { ...p, status, waktu: catatan?.waktuHadir ?? null, menitTerlambat: catatan?.menitTerlambat ?? 0 };
  });
}
