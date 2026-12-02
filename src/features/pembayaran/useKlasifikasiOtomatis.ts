/**
 * [SRS-025] Menyelesaikan klasifikasi presensi yang belum punya `statusWaktu`.
 * Dijalankan di perangkat praktikan (presensinya sendiri) dan di perangkat Asprak/Aslab
 * (presensi Lab yang mereka kelola), sehingga tagihan tetap dibuat walaupun aplikasi praktikan
 * tertutup sesaat setelah presensi. Setiap presensi dicoba sekali per kebijakan Lab.
 */
import { useEffect, useRef } from 'react';

import type { usePracticumData } from '../data-praktikum/hooks';
import { cobaKlasifikasi } from '../../services/dendaService';

export function useKlasifikasiOtomatis(practicum: ReturnType<typeof usePracticumData> | null) {
  const dicoba = useRef(new Set<string>());
  const rows = practicum?.attendance.data;
  const classes = practicum?.classes.data;

  useEffect(() => {
    if (!rows || !classes) return;
    const kebijakan = new Map(classes.map((k) => [k.id, `${k.nominalDenda ?? ''}|${k.toleransiMenit ?? ''}`]));
    for (const row of rows) {
      if (row.statusWaktu) continue;
      const classId = row.id.split('~')[0];
      const kunci = `${row.id}|${kebijakan.get(classId) ?? ''}`;
      if (dicoba.current.has(kunci)) continue;
      dicoba.current.add(kunci);
      void cobaKlasifikasi(row.id);
    }
  }, [rows, classes]);
}
