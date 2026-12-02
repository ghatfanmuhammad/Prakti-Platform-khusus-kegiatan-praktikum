import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type FirestoreError,
} from 'firebase/firestore';

import { auth, db } from '../../services/firebase';

/**
 * Koreksi kehadiran oleh Asprak pengampu.
 *
 * Koreksi disimpan terpisah di `koreksiPresensi/{classId~sessionId~praktikanId}` dan TIDAK mengubah
 * catatan presensi asli (`attendance`) maupun lokasinya, sama seperti keputusan izin.
 * Tagihan denda tidak ikut berubah karena koreksi.
 */
export type StatusKoreksi = 'hadir' | 'tidak_hadir';

export const LABEL_KOREKSI: Record<StatusKoreksi, string> = {
  hadir: 'Hadir',
  tidak_hadir: 'Tidak hadir',
};

export const ALASAN_MIN = 3;
export const ALASAN_MAX = 200;

export interface KoreksiPresensi {
  id: string;
  classId: string;
  /** Format `classId~sessionId`, sama dengan `Sesi.id`. */
  sesiId: string;
  praktikanId: string;
  status: StatusKoreksi;
  alasan: string;
  olehUid: string;
}

export const koreksiId = (sesiId: string, praktikanId: string) => `${sesiId}~${praktikanId}`;

/** Mengembalikan pesan galat, atau null bila input koreksi valid. */
export function validasiKoreksi(status: string, alasan: string): string | null {
  if (status !== 'hadir' && status !== 'tidak_hadir') return 'Pilih status Hadir atau Tidak hadir.';
  const bersih = alasan.trim();
  if (bersih.length < ALASAN_MIN) return `Alasan koreksi wajib diisi (minimal ${ALASAN_MIN} karakter).`;
  if (alasan.length > ALASAN_MAX) return `Alasan koreksi maksimal ${ALASAN_MAX} karakter.`;
  return null;
}

export function formatKoreksiError(error: unknown): string {
  const code = (error as { code?: string })?.code?.replace('firestore/', '');
  if (code === 'permission-denied') {
    return 'Hanya Asprak pengampu Lab ini yang dapat mengoreksi presensi, dan sesi harus sudah dibuka.';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'Tidak dapat terhubung. Periksa koneksi internet lalu coba lagi.';
  }
  if (error instanceof Error && !code) return error.message;
  return 'Koreksi presensi gagal disimpan. Coba lagi.';
}

function bacaKoreksi(id: string, d: Record<string, unknown>): KoreksiPresensi | null {
  if (d.status !== 'hadir' && d.status !== 'tidak_hadir') return null;
  return {
    id,
    classId: String(d.classId ?? ''),
    sesiId: String(d.sesiId ?? ''),
    praktikanId: String(d.praktikanId ?? ''),
    status: d.status,
    alasan: String(d.alasan ?? ''),
    olehUid: String(d.olehUid ?? ''),
  };
}

/** Menyimpan (membuat atau mengganti) koreksi kehadiran satu praktikan pada satu sesi. */
export async function simpanKoreksi(
  sesi: { id: string; classId?: string },
  praktikanId: string,
  status: StatusKoreksi,
  alasan: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Silakan masuk kembali sebelum mengoreksi presensi.');
  if (!sesi.classId) throw new Error('Data sesi tidak lengkap. Muat ulang lalu coba lagi.');
  const galat = validasiKoreksi(status, alasan);
  if (galat) throw new Error(galat);

  await setDoc(doc(db, 'koreksiPresensi', koreksiId(sesi.id, praktikanId)), {
    classId: sesi.classId,
    sesiId: sesi.id,
    praktikanId,
    status,
    alasan: alasan.trim(),
    olehUid: user.uid,
    updatedAt: serverTimestamp(),
  });
}

/** Membatalkan koreksi sehingga status kembali mengikuti catatan presensi asli. */
export async function hapusKoreksi(sesiId: string, praktikanId: string): Promise<void> {
  if (!auth.currentUser) throw new Error('Silakan masuk kembali sebelum mengubah data.');
  await deleteDoc(doc(db, 'koreksiPresensi', koreksiId(sesiId, praktikanId)));
}

/** Staf Lab: berlangganan koreksi pada satu sesi. */
export function subscribeKoreksiSesi(
  sesi: { id: string; classId?: string },
  onData: (daftar: KoreksiPresensi[]) => void,
  onError: (error: FirestoreError) => void,
): () => void {
  if (!sesi.classId) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, 'koreksiPresensi'),
    where('classId', '==', sesi.classId),
    where('sesiId', '==', sesi.id),
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.flatMap((d) => bacaKoreksi(d.id, d.data()) ?? [])),
    onError,
  );
}

/** Praktikan: berlangganan koreksi milik sendiri di semua sesi. */
export function subscribeKoreksiSaya(
  uid: string,
  onData: (daftar: KoreksiPresensi[]) => void,
  onError: (error: FirestoreError) => void,
): () => void {
  const q = query(collection(db, 'koreksiPresensi'), where('praktikanId', '==', uid));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.flatMap((d) => bacaKoreksi(d.id, d.data()) ?? [])),
    onError,
  );
}
