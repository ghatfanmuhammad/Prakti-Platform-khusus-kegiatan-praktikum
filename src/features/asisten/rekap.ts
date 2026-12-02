import type { Praktikan, Presensi } from '../../types';
import type { PengajuanIzin } from '../../services/izinService';
import type { KoreksiPresensi } from '../presensi/koreksi';

export type StatusRekap =
  | 'tepat_waktu'
  | 'terlambat'
  | 'izin'
  | 'belum'
  | 'diproses'
  | 'hadir_koreksi'
  | 'tidak_hadir_koreksi';
export const LABEL_REKAP: Record<StatusRekap, string> = {
  tepat_waktu: 'Tepat waktu',
  terlambat: 'Terlambat',
  izin: 'Izin',
  belum: 'Belum hadir',
  diproses: 'Menunggu klasifikasi server',
  hadir_koreksi: 'Hadir (dikoreksi)',
  tidak_hadir_koreksi: 'Tidak hadir (dikoreksi)',
};

/** Status yang dihitung sebagai hadir pada ringkasan rekap. */
export const STATUS_HADIR: readonly StatusRekap[] = ['tepat_waktu', 'terlambat', 'diproses', 'hadir_koreksi'];

// A permission is never converted into an attendance row. Approved permission takes display priority,
// then an Asprak correction, then the original attendance record. Corrections never modify attendance.
export function barisRekap(
  sesiId: string,
  peserta: Praktikan[],
  presensi: Presensi[],
  izin: PengajuanIzin[],
  koreksi: KoreksiPresensi[] = [],
) {
  const hadir = new Map(presensi.filter(p => p.sesiId === sesiId).map(p => [p.praktikanId, p]));
  const diizinkan = new Set(izin.filter(i => i.sesiId === sesiId && i.status === 'Disetujui').map(i => i.praktikanId));
  const dikoreksi = new Map(koreksi.filter(k => k.sesiId === sesiId).map(k => [k.praktikanId, k]));
  return peserta.map(p => {
    const catatan = hadir.get(p.id);
    const koreksiIni = diizinkan.has(p.id) ? undefined : dikoreksi.get(p.id);
    const status: StatusRekap = diizinkan.has(p.id)
      ? 'izin'
      : koreksiIni
        ? koreksiIni.status === 'hadir' ? 'hadir_koreksi' : 'tidak_hadir_koreksi'
        : catatan ? catatan.statusWaktu ?? 'diproses' : 'belum';
    return {
      ...p,
      status,
      waktu: catatan?.waktuHadir ?? null,
      menitTerlambat: catatan?.menitTerlambat ?? 0,
      koreksi: koreksiIni ?? null,
    };
  });
}
