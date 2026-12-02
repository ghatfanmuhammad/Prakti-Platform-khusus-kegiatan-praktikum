/**
 * [SRS-017] Tanpa server push (Firebase paket gratis), notifikasi dibuat oleh aplikasi praktikan
 * sendiri saat data yang tersimpan berubah (lihat features/notifikasi/usePemantauNotifikasi.ts).
 * Fungsi kirim* tetap dipanggil setelah perubahan berhasil disimpan dan melaporkan mode lokal
 * kepada staf, sehingga alur "simpan dulu, baru beri tahu" tidak berubah.
 */
import { doc, runTransaction } from 'firebase/firestore';
import type { HasilKirim } from '../features/notifikasi/pesan';
import { db } from './firebase';

const tokenRef = (uid: string) => doc(db, 'pushTokens', uid);

/**
 * Menghapus token push lama (dari versi yang memakai server push) milik perangkat ini.
 * Hanya menghapus bila token tersimpan masih milik perangkat ini (bukan perangkat lain yang lebih baru).
 */
export async function hapusTokenPerangkat(uid: string, token: string) {
  const ref = tokenRef(uid);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists() && snap.data().token === token) tx.delete(ref);
  });
}

const LOKAL: HasilKirim = { penerima: 0, terkirim: 0, tanpaToken: 0, gagal: 0, lokal: true };

export const kirimSesiDibuka = async (_classId: string, _sessionId: string): Promise<HasilKirim> => LOKAL;
export const kirimJadwalBerubah = async (_classId: string, _scheduleId: string): Promise<HasilKirim> => LOKAL;
export const kirimSesiDijadwalUlang = async (_classId: string, _sessionId: string): Promise<HasilKirim> => LOKAL;
export const kirimKeputusanIzin = async (_izinId: string): Promise<HasilKirim> => LOKAL;
