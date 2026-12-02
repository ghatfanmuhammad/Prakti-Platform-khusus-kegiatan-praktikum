import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type FirestoreError,
} from 'firebase/firestore';

import { auth, db } from '../../services/firebase';

/**
 * Ulasan praktikum: praktikan menulis komentar untuk sesi yang sudah ditutup dan ia hadiri.
 * Hanya TEKS yang disimpan di `ulasanPraktikum/{classId~sessionId~praktikanId}`; sentimen dihitung
 * di aplikasi staf saat ditampilkan, sehingga label tidak bisa dipalsukan dari aplikasi praktikan.
 */
export interface UlasanPraktikum {
  id: string;
  classId: string;
  /** Format `classId~sessionId`, sama dengan `Sesi.id`. */
  sesiId: string;
  praktikanId: string;
  komentar: string;
}

export const KOMENTAR_MIN = 5;
export const KOMENTAR_MAX = 500;

export const ulasanId = (sesiId: string, praktikanId: string) => `${sesiId}~${praktikanId}`;

/** Mengembalikan pesan galat, atau null bila komentar valid. */
export function validasiKomentar(komentar: string): string | null {
  if (komentar.trim().length < KOMENTAR_MIN) return `Ulasan minimal ${KOMENTAR_MIN} karakter.`;
  if (komentar.length > KOMENTAR_MAX) return `Ulasan maksimal ${KOMENTAR_MAX} karakter.`;
  return null;
}

export function formatUlasanError(error: unknown): string {
  const code = (error as { code?: string })?.code?.replace('firestore/', '');
  if (code === 'permission-denied') {
    return 'Ulasan hanya bisa ditulis untuk sesi yang sudah ditutup dan kamu hadiri.';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'Tidak dapat terhubung. Periksa koneksi internet lalu coba lagi.';
  }
  if (error instanceof Error && !code) return error.message;
  return 'Ulasan gagal disimpan. Coba lagi.';
}

function bacaUlasan(id: string, d: Record<string, unknown>): UlasanPraktikum {
  return {
    id,
    classId: String(d.classId ?? ''),
    sesiId: String(d.sesiId ?? ''),
    praktikanId: String(d.praktikanId ?? ''),
    komentar: String(d.komentar ?? ''),
  };
}

/** Praktikan menulis atau mengubah ulasannya sendiri untuk satu sesi. */
export async function simpanUlasan(sesi: { id: string; classId?: string }, komentar: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Silakan masuk kembali sebelum menulis ulasan.');
  if (!sesi.classId) throw new Error('Data sesi tidak lengkap. Muat ulang lalu coba lagi.');
  const galat = validasiKomentar(komentar);
  if (galat) throw new Error(galat);

  const ref = doc(db, 'ulasanPraktikum', ulasanId(sesi.id, user.uid));
  await runTransaction(db, async (tx) => {
    const lama = await tx.get(ref);
    const now = serverTimestamp();
    const isi = {
      classId: sesi.classId,
      sesiId: sesi.id,
      praktikanId: user.uid,
      komentar: komentar.trim(),
      updatedAt: now,
    };
    if (lama.exists()) tx.update(ref, isi);
    else tx.set(ref, { ...isi, createdAt: now });
  });
}

/** Staf Lab: berlangganan ulasan pada satu sesi. */
export function subscribeUlasanSesi(
  sesi: { id: string; classId?: string },
  onData: (daftar: UlasanPraktikum[]) => void,
  onError: (error: FirestoreError) => void,
): () => void {
  if (!sesi.classId) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, 'ulasanPraktikum'),
    where('classId', '==', sesi.classId),
    where('sesiId', '==', sesi.id),
  );
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => bacaUlasan(d.id, d.data()))), onError);
}

/** Praktikan: berlangganan ulasan milik sendiri. */
export function subscribeUlasanSaya(
  uid: string,
  onData: (daftar: UlasanPraktikum[]) => void,
  onError: (error: FirestoreError) => void,
): () => void {
  const q = query(collection(db, 'ulasanPraktikum'), where('praktikanId', '==', uid));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => bacaUlasan(d.id, d.data()))), onError);
}
