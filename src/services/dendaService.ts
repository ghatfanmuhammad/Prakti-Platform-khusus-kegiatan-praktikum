/**
 * [SRS-025] Klasifikasi presensi dan pembuatan tagihan denda tanpa Cloud Functions.
 *
 * Presensi disimpan lebih dulu dengan waktu server (`waktuHadir`). Setelah itu aplikasi
 * (praktikan pemilik presensi, atau Asprak/Aslab Lab tersebut) menulis klasifikasi dan, bila
 * terlambat, satu tagihan `denda/{attendanceId}` dalam satu transaksi. Security Rules menghitung
 * ulang klasifikasi dari waktu server, jadwal, dan toleransi Lab, jadi hasilnya tidak bisa diubah.
 */
import { doc, runTransaction, serverTimestamp, type Timestamp } from 'firebase/firestore';

import type { Denda } from '../features/pembayaran/kontrak';
import {
  hitungKeterlambatan,
  mulaiSesiMs,
  nominalDendaValid,
  pecahAttendanceId,
  toleransiLab,
} from '../features/pembayaran/kebijakanDenda';
import { db } from './firebase';

export type HasilKlasifikasi = 'sudah' | 'tepat_waktu' | 'terlambat' | 'tidak_ada' | 'kebijakan_belum_lengkap';

export async function klasifikasiPresensi(attendanceId: string): Promise<HasilKlasifikasi> {
  const ids = pecahAttendanceId(attendanceId);
  const hadirRef = doc(db, 'attendance', attendanceId);
  const dendaRef = doc(db, 'denda', attendanceId);
  const bebasRef = doc(db, 'pembebasanDenda', attendanceId);
  return runTransaction(db, async (tx) => {
    const hadirSnap = await tx.get(hadirRef);
    const hadir = hadirSnap.data();
    if (!hadirSnap.exists() || !hadir) return 'tidak_ada';
    if (hadir.statusWaktu === 'tepat_waktu' || hadir.statusWaktu === 'terlambat') return 'sudah';
    if (hadir.classId !== ids.classId || hadir.sessionId !== ids.sessionId || hadir.praktikanId !== ids.praktikanId)
      throw new Error('Identitas presensi tidak cocok.');
    const waktuHadir = hadir.waktuHadir as Timestamp | undefined;
    if (!waktuHadir || typeof waktuHadir.toMillis !== 'function') return 'tidak_ada';

    const kelasSnap = await tx.get(doc(db, 'classes', ids.classId));
    const sesiSnap = await tx.get(doc(db, 'classes', ids.classId, 'sessions', ids.sessionId));
    const kelas = kelasSnap.data();
    const sesi = sesiSnap.data();
    if (!kelas || !sesi || typeof sesi.scheduleId !== 'string') return 'kebijakan_belum_lengkap';
    const jadwal = (await tx.get(doc(db, 'classes', ids.classId, 'schedules', sesi.scheduleId))).data();
    // Tanpa nominal denda yang sah, tagihan tidak bisa dibuat; klasifikasi ditunda sampai Lab diatur.
    if (!jadwal || !nominalDendaValid(kelas.nominalDenda)) return 'kebijakan_belum_lengkap';

    // Security Rules menghitung keterlambatan sampai tingkat nanodetik; bila ada sisa < 1 ms, bulatkan ke atas.
    const extraNs = typeof waktuHadir.nanoseconds === 'number' ? waktuHadir.nanoseconds % 1_000_000 : 0;
    const waktuHadirMs = waktuHadir.toMillis() + (extraNs > 0 ? 1 : 0);

    let hasil;
    try {
      hasil = hitungKeterlambatan(waktuHadirMs, mulaiSesiMs(sesi.tanggal, jadwal.mulai), toleransiLab(kelas.toleransiMenit));
    } catch {
      return 'kebijakan_belum_lengkap';
    }

    const [dendaSnap, bebasSnap] = [await tx.get(dendaRef), await tx.get(bebasRef)];
    tx.update(hadirRef, { statusWaktu: hasil.statusWaktu, menitTerlambat: hasil.menitTerlambat });
    if (hasil.statusWaktu === 'tepat_waktu' || dendaSnap.exists()) return hasil.statusWaktu;
    const sekarang = serverTimestamp();
    const denda: Omit<Denda, 'id'> = {
      ...ids,
      attendanceId,
      sesiNama: `${kelas.namaPraktikum} · ${sesi.modul}`.slice(0, 200),
      tanggal: sesi.tanggal,
      menitTerlambat: hasil.menitTerlambat,
      nominal: kelas.nominalDenda,
      status: bebasSnap.exists() ? 'dibebaskan' : 'belum_dibayar',
      orderIdTerakhir: null,
      createdAt: sekarang,
      updatedAt: sekarang,
    };
    tx.set(dendaRef, denda);
    return 'terlambat';
  });
}

/** Mencoba mengklasifikasikan sekali; kegagalan dicatat tanpa mengganggu alur utama. */
export async function cobaKlasifikasi(attendanceId: string): Promise<HasilKlasifikasi | null> {
  try {
    return await klasifikasiPresensi(attendanceId);
  } catch (err) {
    console.warn('Klasifikasi presensi tertunda:', attendanceId, err);
    return null;
  }
}
