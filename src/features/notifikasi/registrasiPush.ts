/**
 * [SRS-017/SRS-018] Meminta izin notifikasi dan menyiapkan channel Android.
 * Tanpa server push (Firebase paket gratis), notifikasi ditampilkan sebagai notifikasi lokal oleh
 * aplikasi praktikan saat data berubah (lihat usePemantauNotifikasi). Notifikasi lokal juga
 * berjalan di Expo Go Android, berbeda dengan push dari server.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { PermissionsAndroid, Platform } from 'react-native';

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

async function periksaIzinAndroidFallback(mintaIzin: boolean): Promise<StatusPush | null> {
  const versi = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version);
  // Android < 13 (API < 33) tidak memerlukan izin runtime POST_NOTIFICATIONS.
  if (Number.isFinite(versi) && versi < 33) {
    return { kind: 'aktif' };
  }
  const perm = PermissionsAndroid?.PERMISSIONS?.POST_NOTIFICATIONS;
  if (!perm || typeof PermissionsAndroid?.check !== 'function') return null;
  try {
    const sudah = await PermissionsAndroid.check(perm);
    if (sudah) return { kind: 'aktif' };
    if (!mintaIzin || typeof PermissionsAndroid?.request !== 'function') {
      return { kind: 'izin_ditolak', bisaDimintaLagi: true };
    }
    const hasil = await PermissionsAndroid.request(perm);
    if (hasil === PermissionsAndroid.RESULTS.GRANTED) {
      return { kind: 'aktif' };
    }
    return {
      kind: 'izin_ditolak',
      bisaDimintaLagi: hasil !== PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
    };
  } catch {
    return null;
  }
}

/**
 * Memeriksa/meminta izin notifikasi.
 * @param mintaIzin false untuk sekadar memeriksa ulang tanpa memunculkan dialog izin.
 */
export async function daftarkanPerangkat(mintaIzin = true): Promise<StatusPush> {
  if (Platform.OS === 'web') return { kind: 'tidak_didukung', pesan: 'Notifikasi hanya tersedia di aplikasi Android/iOS.' };

  // Android 13+ baru menampilkan dialog izin setelah channel dibuat.
  // Kegagalan pembuatan channel tidak boleh menghentikan pemeriksaan izin notifikasi.
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Kegiatan praktikum',
        description: 'Sesi dibuka, perubahan jadwal, keputusan izin, dan tagihan',
        importance: AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
      });
    } catch (err) {
      console.warn('Gagal menyiapkan channel notifikasi:', err);
    }
  }

  try {
    let izin = await Notifications.getPermissionsAsync();
    if (!izin.granted && izin.canAskAgain && mintaIzin) {
      izin = await Notifications.requestPermissionsAsync({
        android: {},
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      });
    }
    const provisional = izin.ios?.status === IosAuthorizationStatus.PROVISIONAL;
    if (!izin.granted && !provisional) {
      return { kind: 'izin_ditolak', bisaDimintaLagi: izin.canAskAgain };
    }
    return { kind: 'aktif' };
  } catch (err) {
    console.warn('Gagal memeriksa izin notifikasi:', err);
    if (Platform.OS === 'android') {
      const fallback = await periksaIzinAndroidFallback(mintaIzin);
      if (fallback) return fallback;
    }
    const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
    return { kind: 'gagal', pesan: `Izin notifikasi tidak dapat diperiksa di perangkat ini${detail}.` };
  }
}
