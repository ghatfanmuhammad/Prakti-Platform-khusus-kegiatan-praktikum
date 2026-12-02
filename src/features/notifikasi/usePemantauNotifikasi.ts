/**
 * [SRS-017/SRS-029] Menampilkan notifikasi lokal di perangkat praktikan saat data berubah
 * (pengganti push dari Cloud Functions, yang butuh Firebase paket berbayar).
 * Berjalan selama aplikasi terbuka atau masih aktif di latar belakang. Perubahan yang terjadi saat
 * aplikasi tertutup tetap diberitahukan begitu aplikasi dibuka lagi, karena keadaan terakhir
 * yang sudah dilihat disimpan di perangkat.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { usePrakti } from '../../context/PraktiContext';
import { subscribeIzinPraktikan, type PengajuanIzin } from '../../services/izinService';
import { subscribeDenda, subscribePembayaran } from '../../services/pembayaranService';
import type { Denda, Pembayaran } from '../pembayaran/kontrak';
import { deteksiPerubahan, ringkasKeadaan, type DataPantau, type KeadaanPantau } from './pemantau';
import { CHANNEL_ID } from './pesan';

const kunci = (uid: string) => `@prakti/pantau/v1/${uid}`;

function useLangganan<T>(uid: string | null, mulai: (uid: string, onData: (daftar: T[]) => void, onError: () => void) => () => void) {
  const [hasil, setHasil] = useState<{ uid: string; daftar: T[] } | null>(null);
  useEffect(() => {
    if (!uid) return;
    // Sumber yang gagal dimuat tidak dibandingkan (null), agar tidak dianggap kosong.
    return mulai(uid, (daftar) => setHasil({ uid, daftar }), () => setHasil(null));
  }, [uid, mulai]);
  return hasil && hasil.uid === uid ? hasil.daftar : null;
}

const langgananIzin = (uid: string, onData: (d: PengajuanIzin[]) => void, onError: () => void) =>
  subscribeIzinPraktikan(uid, (h) => { if (!h.dariCache) onData(h.daftar); }, onError);
const langgananDenda = (uid: string, onData: (d: Denda[]) => void, onError: () => void) =>
  subscribeDenda(uid, (h) => { if (!h.dariCache) onData(h.daftar); }, onError);
const langgananPembayaran = (uid: string, onData: (d: Pembayaran[]) => void, onError: () => void) =>
  subscribePembayaran(uid, (h) => { if (!h.dariCache) onData(h.daftar); }, onError);

/** @param aktif true bila izin notifikasi diberikan; tanpa izin keadaan tetap diperbarui tanpa menampilkan apa pun. */
export function usePemantauNotifikasi(uid: string | null, aktif: boolean) {
  const { practicum } = usePrakti();
  const izin = useLangganan(uid, langgananIzin);
  const denda = useLangganan(uid, langgananDenda);
  const pembayaran = useLangganan(uid, langgananPembayaran);
  const tree = practicum?.tree;
  const siapPraktikum = !!practicum && !practicum.loading && !practicum.error && !!tree && !tree.loading;

  const data = useMemo<DataPantau | null>(() => {
    if (!uid || !siapPraktikum || !tree || !izin || !denda || !pembayaran) return null;
    const hasil: DataPantau = { jadwal: {}, sesi: {}, izin: {}, denda: {}, pembayaran: {} };
    for (const [classId, rec] of Object.entries(tree.data)) {
      if (!rec.klass) continue;
      const kelas = { id: classId, namaPraktikum: rec.klass.namaPraktikum, kode: rec.klass.kode };
      for (const j of rec.schedules) {
        hasil.jadwal[`${classId}~${j.id}`] = { hari: j.hari, mulai: j.mulai, selesai: j.selesai, ruangan: j.ruangan, labId: j.labId, kelas };
      }
      for (const s of rec.sessions) {
        hasil.sesi[`${classId}~${s.id}`] = { status: s.status, tanggal: s.tanggal, scheduleId: s.scheduleId, modul: s.modul, topik: s.topik ?? null, kelas };
      }
    }
    for (const i of izin) if (i.id) hasil.izin[i.id] = { status: i.status, sesiNama: i.sesiNama, reviewedBy: i.reviewedBy };
    for (const d of denda) hasil.denda[d.id] = { status: d.status, sesiNama: d.sesiNama, menitTerlambat: d.menitTerlambat, nominal: d.nominal };
    for (const p of pembayaran) hasil.pembayaran[p.orderId] = { status: p.status, sesiNama: p.sesiNama, nominal: p.nominal };
    return hasil;
  }, [uid, siapPraktikum, tree, izin, denda, pembayaran]);

  const keadaan = useRef<{ uid: string; nilai: KeadaanPantau | null } | null>(null);
  const antrean = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!uid || !data || Platform.OS === 'web') return;
    // Diproses berurutan agar dua pembaruan cepat tidak menampilkan notifikasi yang sama dua kali.
    antrean.current = antrean.current.then(async () => {
      if (keadaan.current?.uid !== uid) {
        const tersimpan = await AsyncStorage.getItem(kunci(uid)).catch(() => null);
        keadaan.current = { uid, nilai: tersimpan ? JSON.parse(tersimpan) as KeadaanPantau : null };
      }
      const perubahan = deteksiPerubahan(keadaan.current.nilai, data);
      const baru = ringkasKeadaan(data);
      keadaan.current = { uid, nilai: baru };
      await AsyncStorage.setItem(kunci(uid), JSON.stringify(baru)).catch(() => {});
      if (!aktif) return;
      for (const isi of perubahan) {
        await Notifications.scheduleNotificationAsync({
          content: { title: isi.title, body: isi.body, data: isi.data, sound: 'default' },
          // Android: tampil langsung di channel prioritas tinggi yang dibuat saat meminta izin.
          trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
        }).catch((err) => console.warn('Gagal menampilkan notifikasi:', err));
      }
    });
  }, [uid, data, aktif]);
}
