/**
 * [SRS-017/SRS-018] Status notifikasi lokal untuk praktikan, Asprak, dan Aslab yang login dengan Firebase.
 * - Meminta izin notifikasi setelah login, lalu menampilkan notifikasi lokal saat data berubah.
 * - Memeriksa ulang saat aplikasi kembali aktif (mis. setelah izin diaktifkan di Pengaturan).
 * - Membuka layar terkait sesuai peran saat notifikasi diketuk.
 */
import * as Notifications from 'expo-notifications';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';

import { usePrakti } from '../../context/PraktiContext';
import { router, useRootNavigationState } from 'expo-router';
import type { Role } from '../../types';
import { canOpenRoute, ROLE_LABELS, userUid } from '../auth/roles';
import { ruteNotifikasi } from './aksi';
import { lepasRegistrasi, sinkronkanPerangkat } from './sinkronisasiPush';
import type { DataNotifikasi } from './pesan';
import { aturTampilanNotifikasi, type StatusPush } from './registrasiPush';
import { useResponNotifikasi } from './useResponNotifikasi';
import { tampilkanNotifikasiSistem, usePemantauNotifikasi } from './usePemantauNotifikasi';

aturTampilanNotifikasi();

interface NotifikasiContextValue {
  /** null bila notifikasi tidak relevan (belum login atau mode demo). */
  status: StatusPush | null;
  daftarUlang: () => void;
  /** Mengirim satu notifikasi uji coba ke perangkat ini; mengembalikan pesan galat bila gagal. */
  tesNotifikasi: () => Promise<string | null>;
  /** Dipanggil sebelum logout agar perangkat berhenti menerima notifikasi akun ini. */
  lepasPerangkat: () => Promise<void>;
}

const NotifikasiContext = createContext<NotifikasiContextValue | null>(null);

export function NotifikasiProvider({ children }: { children: ReactNode }) {
  const { currentUser, practicum } = usePrakti();
  // Semua akun yang login dengan Firebase (praktikan, asprak, aslab) mendapat notifikasi lokal; mode demo tidak.
  const role = currentUser && practicum ? currentUser.role : null;
  const uid = currentUser && practicum ? userUid(currentUser) : null;
  const [hasil, setHasil] = useState<{ uid: string; status: StatusPush } | null>(null);
  const berjalan = useRef<Promise<void> | null>(null);
  const permintaan = useRef(0);
  const sedangKeluar = useRef(false);

  const daftar = useCallback(
    (mintaIzin: boolean) => {
      if (!uid || sedangKeluar.current) return Promise.resolve();
      if (berjalan.current) return berjalan.current;
      const nomor = ++permintaan.current;
      const tugas = (async () => {
        const status = await sinkronkanPerangkat(uid, Platform.OS === 'ios' ? 'ios' : 'android', mintaIzin,
          () => nomor === permintaan.current);
        if (nomor === permintaan.current) setHasil({ uid, status });
      })().finally(() => { berjalan.current = null; });
      berjalan.current = tugas;
      return tugas;
    },
    [uid],
  );

  useEffect(() => {
    let aktif = true;
    const batalkan = () => { permintaan.current++; };
    sedangKeluar.current = false;
    // Wait for the previous account/request, also safe under Strict Mode effect replay.
    void (async () => {
      await berjalan.current;
      if (aktif && uid) await daftar(true);
    })();
    return () => { aktif = false; batalkan(); };
  }, [uid, daftar]);

  const status = useMemo(() => uid && hasil?.uid === uid ? hasil.status : uid ? ({ kind: 'memeriksa' } as const) : null, [uid, hasil]);
  const statusRef = useRef(status);
  useEffect(() => { statusRef.current = status; }, [status]);

  // Setelah pengguna mengubah izin di Pengaturan lalu kembali ke aplikasi, periksa ulang tanpa dialog
  useEffect(() => {
    if (!uid) return;
    const sub = AppState.addEventListener('change', (state) => {
      const kind = statusRef.current?.kind;
      if (state === 'active' && kind !== 'memeriksa') void daftar(false);
    });
    return () => sub.remove();
  }, [uid, daftar]);

  const daftarUlang = useCallback(() => void daftar(true), [daftar]);

  const tesNotifikasi = useCallback(async () => {
    if (Platform.OS === 'web') return 'Notifikasi hanya tersedia di aplikasi Android/iOS.';
    const labelPeran = role ? ROLE_LABELS[role] : 'Pengguna';
    return tampilkanNotifikasiSistem({
      title: 'Tes Notifikasi PRAKTI',
      body: `Notifikasi untuk akun ${labelPeran} siap ditampilkan di perangkat ini.`,
    });
  }, [role]);

  const lepasPerangkat = useCallback(async () => {
    sedangKeluar.current = true;
    permintaan.current++;
    await berjalan.current;
    if (!uid || role !== 'praktikan') return;
    try {
      await lepasRegistrasi(uid);
    } catch (err) {
      console.warn('Gagal menghapus token push:', err);
    }
  }, [uid, role]);

  useBukaLayarDariNotifikasi(uid, role);
  usePemantauNotifikasi(uid, role, status?.kind === 'aktif', status?.kind === 'memeriksa');

  return (
    <NotifikasiContext.Provider value={{ status, daftarUlang, tesNotifikasi, lepasPerangkat }}>
      {children}
    </NotifikasiContext.Provider>
  );
}

/** Mengetuk notifikasi membuka layar terkait (juga saat aplikasi dibuka dari notifikasi). */
function useBukaLayarDariNotifikasi(uid: string | null, role: Role | null) {
  const respons = useResponNotifikasi();
  const rootNavigation = useRootNavigationState();
  const ditangani = useRef<string | null>(null);
  const [percobaan, setPercobaan] = useState(0);

  useEffect(() => {
    if (!uid || !role || !respons || respons.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = respons.notification.request.identifier;
    if (ditangani.current === id) return;
    // Navigator bisa belum siap sesaat setelah login dipulihkan
    if (!rootNavigation?.key) {
      if (percobaan >= 20) return;
      const timer = setTimeout(() => setPercobaan((n) => n + 1), 300);
      return () => clearTimeout(timer);
    }
    ditangani.current = id;
    const rute = ruteNotifikasi(
      respons.notification.request.content.data as Partial<DataNotifikasi> | undefined,
      role,
    );
    if (rute && canOpenRoute(role, rute.screen)) {
      router.push({ pathname: '/[role]/[screen]', params: { role, ...rute } });
    }
  }, [uid, role, respons, percobaan, rootNavigation?.key]);
}

export function useNotifikasi(): NotifikasiContextValue {
  const value = useContext(NotifikasiContext);
  if (!value) throw new Error('useNotifikasi harus dipakai di dalam NotifikasiProvider');
  return value;
}
