/**
 * [SRS-017/SRS-018] Meminta izin notifikasi dan menyiapkan channel Android.
 * Tanpa server push (Firebase paket gratis), notifikasi ditampilkan sebagai notifikasi lokal oleh
 * aplikasi praktikan saat data berubah (lihat usePemantauNotifikasi). Notifikasi lokal juga
 * berjalan di Expo Go Android, berbeda dengan push dari server.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';

import { CHANNEL_ID } from './pesan';

export type StatusPush =
  | { kind: 'memeriksa' }
  | { kind: 'aktif' }
  | { kind: 'izin_ditolak'; bisaDimintaLagi: boolean }
  | { kind: 'tidak_didukung'; pesan: string }
  | { kind: 'gagal'; pesan: string };

/** Notifikasi tetap tampil sebagai banner saat aplikasi sedang dibuka. */
export function aturTampilanNotifikasi() {
  if (Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Memeriksa/meminta izin notifikasi.
 * @param mintaIzin false untuk sekadar memeriksa ulang tanpa memunculkan dialog izin.
 */
export async function daftarkanPerangkat(mintaIzin = true): Promise<StatusPush> {
  if (Platform.OS === 'web') return { kind: 'tidak_didukung', pesan: 'Notifikasi hanya tersedia di aplikasi Android/iOS.' };

  try {
    // Android 13+ baru menampilkan dialog izin setelah channel dibuat
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Kegiatan praktikum',
        description: 'Sesi dibuka, perubahan jadwal, keputusan izin, dan tagihan',
        importance: AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    let izin = await Notifications.getPermissionsAsync();
    if (!izin.granted && izin.canAskAgain && mintaIzin) {
      izin = await Notifications.requestPermissionsAsync();
    }
    const provisional = izin.ios?.status === IosAuthorizationStatus.PROVISIONAL;
    if (!izin.granted && !provisional) {
      return { kind: 'izin_ditolak', bisaDimintaLagi: izin.canAskAgain };
    }
    return { kind: 'aktif' };
  } catch (err) {
    console.warn('Gagal memeriksa izin notifikasi:', err);
    return { kind: 'gagal', pesan: 'Izin notifikasi tidak dapat diperiksa di perangkat ini.' };
  }
}
