/**
 * [SRS-017/SRS-029] Menampilkan notifikasi lokal di perangkat praktikan, Asprak, dan Aslab
 * saat data Firestore berubah (pengganti push dari Cloud Functions).
 * Berjalan selama aplikasi terbuka atau masih aktif di latar belakang. Perubahan yang terjadi saat
 * aplikasi tertutup tetap diberitahukan begitu aplikasi dibuka lagi, karena keadaan terakhir
 * yang sudah dilihat disimpan di perangkat.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useToast } from '../../components/Toast';
import { usePrakti } from '../../context/PraktiContext';
import { subscribeDaftarIzin, subscribeIzinPraktikan, type PengajuanIzin } from '../../services/izinService';
import { subscribeDenda, subscribeDendaKelas, subscribePembayaran } from '../../services/pembayaranService';
import type { Role } from '../../types';
import type { Denda, Pembayaran } from '../pembayaran/kontrak';
import {
  deteksiPerubahan,
  deteksiPerubahanStaf,
  ringkasKeadaan,
  type DataPantau,
  type KeadaanPantau,
} from './pemantau';
import { CHANNEL_ID, type IsiNotifikasi } from './pesan';

const KOSONG: never[] = [];

const kunci = (uid: string, role: Role) =>
  role === 'praktikan' ? `@prakti/pantau/v1/${uid}` : `@prakti/pantau/v1/${role}/${uid}`;

function useLangganan<T>(
  uid: string | null,
  mulai: (uid: string, onData: (daftar: T[]) => void, onError: () => void) => () => void,
) {
  const [hasil, setHasil] = useState<{ uid: string; daftar: T[] } | null>(null);
  useEffect(() => {
    if (!uid) return;
    // Sumber yang gagal dimuat tidak dibandingkan (null), agar tidak dianggap kosong.
    return mulai(uid, (daftar) => setHasil({ uid, daftar }), () => setHasil(null));
  }, [uid, mulai]);
  return hasil && hasil.uid === uid ? hasil.daftar : null;
}

function useLanggananKunci<T>(
  scopeKey: string | null,
  mulai: (ids: string[], onData: (daftar: T[]) => void, onError: () => void) => () => void,
) {
  const [hasil, setHasil] = useState<{ key: string; daftar: T[] } | null>(null);
  useEffect(() => {
    if (scopeKey === null || scopeKey === '') return;
    const ids = scopeKey.split(',');
    return mulai(ids, (daftar) => setHasil({ key: scopeKey, daftar }), () => setHasil(null));
  }, [scopeKey, mulai]);
  if (scopeKey === '') return KOSONG as T[];
  return scopeKey !== null && hasil && hasil.key === scopeKey ? hasil.daftar : null;
}

const langgananIzinPraktikan = (uid: string, onData: (d: PengajuanIzin[]) => void, onError: () => void) =>
  subscribeIzinPraktikan(uid, (h) => { if (!h.dariCache) onData(h.daftar); }, onError);
const langgananDendaPraktikan = (uid: string, onData: (d: Denda[]) => void, onError: () => void) =>
  subscribeDenda(uid, (h) => { if (!h.dariCache) onData(h.daftar); }, onError);
const langgananPembayaranPraktikan = (uid: string, onData: (d: Pembayaran[]) => void, onError: () => void) =>
  subscribePembayaran(uid, (h) => { if (!h.dariCache) onData(h.daftar); }, onError);

const langgananIzinStaf = (sesiIds: string[], onData: (d: PengajuanIzin[]) => void, onError: () => void) =>
  subscribeDaftarIzin(sesiIds, (h) => { if (!h.dariCache) onData(h.daftar); }, onError);
const langgananDendaStaf = (classIds: string[], onData: (d: Denda[]) => void, onError: () => void) =>
  subscribeDendaKelas(classIds, (h) => { if (!h.dariCache) onData(h.daftar); }, onError);

export async function tampilkanNotifikasiSistem(isi: Omit<IsiNotifikasi, 'data'> & { data?: Record<string, unknown> }): Promise<string | null> {
  const content: Notifications.NotificationContentInput = {
    title: isi.title,
    body: isi.body,
    data: isi.data,
    sound: 'default',
    ...(Platform.OS === 'android' ? { priority: Notifications.AndroidNotificationPriority.MAX } : {}),
  };
  try {
    await Notifications.scheduleNotificationAsync({
      content,
      // Android: tampil langsung di channel prioritas tinggi yang dibuat saat meminta izin.
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
    return null;
  } catch (err) {
    if (Platform.OS === 'android') {
      try {
        await Notifications.scheduleNotificationAsync({ content, trigger: null });
        return null;
      } catch (fallbackErr) {
        console.warn('Gagal menampilkan notifikasi:', fallbackErr);
        return fallbackErr instanceof Error ? fallbackErr.message : 'Gagal menampilkan notifikasi.';
      }
    }
    console.warn('Gagal menampilkan notifikasi:', err);
    return err instanceof Error ? err.message : 'Gagal menampilkan notifikasi.';
  }
}

/** @param aktif true bila izin notifikasi diberikan; tanpa izin keadaan tetap diperbarui tanpa menampilkan apa pun. */
export function usePemantauNotifikasi(
  uid: string | null,
  role: Role | null,
  aktif: boolean,
  menungguIzin = false,
) {
  const { practicum } = usePrakti();
  const toast = useToast();
  const tree = practicum?.tree;
  const classes = practicum?.classes.data;
  const participants = practicum?.participants;
  const attendance = practicum?.attendance;

  const siapPraktikum =
    !!practicum &&
    !practicum.loading &&
    !practicum.error &&
    !practicum.classes.loading &&
    !!tree &&
    !tree.loading;

  const sessionKey = useMemo(() => {
    if (!uid || !role || role === 'praktikan' || !siapPraktikum || !practicum) return null;
    return practicum.sesi.map((s) => s.id).sort().join(',');
  }, [uid, role, siapPraktikum, practicum]);

  const classKey = useMemo(() => {
    if (!uid || role !== 'aslab' || !siapPraktikum || !classes) return null;
    return classes.map((c) => c.id).sort().join(',');
  }, [uid, role, siapPraktikum, classes]);

  const izinPraktikan = useLangganan(role === 'praktikan' ? uid : null, langgananIzinPraktikan);
  const dendaPraktikan = useLangganan(role === 'praktikan' ? uid : null, langgananDendaPraktikan);
  const pembayaranPraktikan = useLangganan(role === 'praktikan' ? uid : null, langgananPembayaranPraktikan);
  const izinStaf = useLanggananKunci(sessionKey, langgananIzinStaf);
  const dendaStaf = useLanggananKunci(classKey, langgananDendaStaf);

  const data = useMemo<DataPantau | null>(() => {
    if (!uid || !role || !siapPraktikum || !tree || !classes || !practicum) return null;
    const hasil: DataPantau = { jadwal: {}, sesi: {}, izin: {}, denda: {}, pembayaran: {} };
    const kelasMap = new Map(classes.map((k) => [k.id, k]));

    for (const [classId, rec] of Object.entries(tree.data)) {
      const k = kelasMap.get(classId) ?? rec.klass;
      if (!k) continue;
      const kelas = { id: classId, namaPraktikum: k.namaPraktikum, kode: k.kode };
      for (const j of rec.schedules) {
        hasil.jadwal[`${classId}~${j.id}`] = { hari: j.hari, mulai: j.mulai, selesai: j.selesai, ruangan: j.ruangan, labId: j.labId, kelas };
      }
      for (const s of rec.sessions) {
        hasil.sesi[`${classId}~${s.id}`] = { status: s.status, tanggal: s.tanggal, scheduleId: s.scheduleId, modul: s.modul, topik: s.topik ?? null, kelas };
      }
    }

    if (role === 'praktikan') {
      if (!izinPraktikan || !dendaPraktikan || !pembayaranPraktikan) return null;
      for (const i of izinPraktikan) if (i.id) hasil.izin[i.id] = { status: i.status, sesiNama: i.sesiNama, reviewedBy: i.reviewedBy };
      for (const d of dendaPraktikan) hasil.denda[d.id] = { status: d.status, sesiNama: d.sesiNama, menitTerlambat: d.menitTerlambat, nominal: d.nominal };
      for (const p of pembayaranPraktikan) hasil.pembayaran[p.orderId] = { status: p.status, sesiNama: p.sesiNama, nominal: p.nominal };
      return hasil;
    }

    if (!izinStaf || !participants || participants.loading) return null;
    const namaPeserta = new Map(participants.data.map((p) => [p.uid, p.nama]));
    for (const i of izinStaf) {
      if (i.id) hasil.izin[i.id] = { status: i.status, sesiNama: i.sesiNama, praktikanNama: i.praktikanNama, reviewedBy: i.reviewedBy };
    }

    if (role === 'asprak') {
      if (!attendance || attendance.loading) return null;
      const sesiMap = new Map(practicum.sesi.map((s) => [s.id, `${s.praktikum} · Kelas ${s.kelas}`]));
      hasil.presensi = {};
      for (const a of attendance.data) {
        hasil.presensi[a.id] = {
          sesiId: a.sesiId,
          praktikanNama: namaPeserta.get(a.praktikanId) ?? 'Praktikan',
          sesiNama: sesiMap.get(a.sesiId) ?? a.sesiId,
          statusWaktu: a.statusWaktu,
          menitTerlambat: a.menitTerlambat,
        };
      }
      return hasil;
    }

    if (!dendaStaf) return null;
    for (const d of dendaStaf) {
      hasil.denda[d.id] = {
        status: d.status,
        sesiNama: d.sesiNama,
        praktikanNama: namaPeserta.get(d.praktikanId) ?? 'Praktikan',
        menitTerlambat: d.menitTerlambat,
        nominal: d.nominal,
      };
    }
    return hasil;
  }, [
    uid,
    role,
    siapPraktikum,
    tree,
    classes,
    practicum,
    izinPraktikan,
    dendaPraktikan,
    pembayaranPraktikan,
    izinStaf,
    dendaStaf,
    participants,
    attendance,
  ]);

  const keadaan = useRef<{ scope: string; nilai: KeadaanPantau | null } | null>(null);
  const antrean = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!uid || !role || !data || menungguIzin || Platform.OS === 'web') return;
    const scope = `${role}:${uid}`;
    const key = kunci(uid, role);
    // Diproses berurutan agar dua pembaruan cepat tidak menampilkan notifikasi yang sama dua kali.
    antrean.current = antrean.current.then(async () => {
      try {
        if (keadaan.current?.scope !== scope) {
          const tersimpan = await AsyncStorage.getItem(key).catch(() => null);
          let nilai: KeadaanPantau | null = null;
          if (tersimpan) {
            try { nilai = JSON.parse(tersimpan) as KeadaanPantau; } catch { nilai = null; }
          }
          keadaan.current = { scope, nilai };
        }
        const perubahan =
          role === 'praktikan'
            ? deteksiPerubahan(keadaan.current.nilai, data)
            : deteksiPerubahanStaf(role, keadaan.current.nilai, data);
        const baru = ringkasKeadaan(data);
        keadaan.current = { scope, nilai: baru };
        await AsyncStorage.setItem(key, JSON.stringify(baru)).catch(() => {});
        if (!aktif) return;
        for (const isi of perubahan) {
          const err = await tampilkanNotifikasiSistem(isi);
          if (err) toast.show(`${isi.title}: ${isi.body}`, 'info');
        }
      } catch (err) {
        console.warn('Pemantau notifikasi gagal memproses perubahan:', err);
      }
    });
  }, [uid, role, data, aktif, menungguIzin, toast]);
}
