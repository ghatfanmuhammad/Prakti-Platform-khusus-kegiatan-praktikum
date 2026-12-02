import AsyncStorage from '@react-native-async-storage/async-storage';
import { hapusTokenPerangkat } from '../../services/notifikasiService';
import { daftarkanPerangkat, type StatusPush } from './registrasiPush';

const kunci = (uid: string) => `@prakti/push/${uid}`;

/**
 * Versi sebelumnya menyimpan token Expo push di pushTokens/{uid}. Tanpa server push, token itu tidak
 * dipakai lagi; bila masih ada di perangkat ini, hapus agar tidak tertinggal.
 */
export async function lepasRegistrasi(uid: string) {
  const token = await AsyncStorage.getItem(kunci(uid));
  if (!token) return;
  // Transaksi hanya menghapus bila token tersimpan masih milik perangkat ini.
  await hapusTokenPerangkat(uid, token);
  await AsyncStorage.removeItem(kunci(uid));
}

export async function sinkronkanPerangkat(
  uid: string,
  _platform: 'android' | 'ios',
  mintaIzin: boolean,
  masihAktif: () => boolean,
): Promise<StatusPush> {
  const status = await daftarkanPerangkat(mintaIzin);
  if (!masihAktif()) return status;
  try {
    await lepasRegistrasi(uid);
  } catch (err) {
    // Pembersihan token lama tidak memengaruhi notifikasi lokal.
    console.warn('Gagal menghapus token push lama:', err);
  }
  return status;
}
