/**
 * [SRS-025] Menyelesaikan klasifikasi presensi yang belum punya `statusWaktu`.
 * Dijalankan di perangkat praktikan (presensinya sendiri) dan di perangkat Asprak/Aslab
 * (presensi Lab yang mereka kelola), sehingga tagihan tetap dibuat walaupun aplikasi praktikan
 * tertutup sesaat setelah presensi. Kegagalan sementara (offline/konflik transaksi) akan dicoba
 * lagi saat data berikutnya masuk, sedangkan hasil final dicatat agar tidak berulang.
 */
import { useEffect, useRef } from 'react';

import type { usePracticumData } from '../data-praktikum/hooks';
import { cobaKlasifikasi } from '../../services/dendaService';

export function useKlasifikasiOtomatis(practicum: ReturnType<typeof usePracticumData> | null) {
  const selesai = useRef(new Set<string>());
  const berjalan = useRef(new Set<string>());
  const rows = practicum?.attendance.data;
  const classes = practicum?.classes.data;
  const tree = practicum?.tree;

  useEffect(() => {
    if (!rows || !classes || !tree || tree.loading) return;
    const kebijakan = new Map(classes.map((k) => [k.id, `${k.nominalDenda ?? ''}|${k.toleransiMenit ?? ''}`]));
    for (const row of rows) {
      if (row.statusWaktu) continue;
      const classId = row.id.split('~')[0];
      if (!tree.data[classId]) continue;
      const kunci = `${row.id}|${kebijakan.get(classId) ?? ''}`;
      if (selesai.current.has(kunci) || berjalan.current.has(row.id)) continue;
      berjalan.current.add(row.id);
      void cobaKlasifikasi(row.id)
        .then((hasil) => {
          if (hasil && hasil !== 'tidak_ada') selesai.current.add(kunci);
        })
        .finally(() => {
          berjalan.current.delete(row.id);
        });
    }
  }, [rows, classes, tree]);
}
