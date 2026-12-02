import { useEffect, useState } from 'react';

import {
  formatKoreksiError,
  subscribeKoreksiSaya,
  subscribeKoreksiSesi,
  type KoreksiPresensi,
} from './koreksi';

interface Hasil<T> {
  key: string;
  attempt: number;
  data: T[];
  error: string | null;
}

/**
 * Berlangganan satu kueri Firestore selama `key` tidak null. Hasil lama dibuang saat key berubah,
 * dan `retry()` memasang ulang langganan.
 */
export function useLanggananDaftar<T>(
  key: string | null,
  subscribe: (onData: (daftar: T[]) => void, onError: (error: unknown) => void) => () => void,
  formatError: (error: unknown) => string,
) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Hasil<T>>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    const stop = subscribe(
      (data) => { if (active) setResult({ key, attempt, data, error: null }); },
      (err) => { if (active) setResult({ key, attempt, data: [], error: formatError(err) }); },
    );
    return () => { active = false; stop(); };
    // `subscribe` dibuat ulang tiap render; langganan cukup diperbarui saat key/attempt berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  const current = key && result?.key === key && result.attempt === attempt ? result : null;
  return {
    data: current?.data ?? [],
    loading: !!key && !current,
    error: current?.error ?? null,
    retry: () => setAttempt((n) => n + 1),
  };
}

/** Koreksi kehadiran pada satu sesi (untuk Rekap staf Lab). Nonaktif di mode demo. */
export function useKoreksiSesi(sesi: { id: string; classId?: string } | undefined, enabled: boolean) {
  const key = enabled && sesi?.classId ? sesi.id : null;
  return useLanggananDaftar<KoreksiPresensi>(
    key,
    (onData, onError) => subscribeKoreksiSesi({ id: sesi!.id, classId: sesi!.classId }, onData, onError),
    formatKoreksiError,
  );
}

/** Koreksi kehadiran milik praktikan yang sedang masuk (untuk Riwayat). Nonaktif di mode demo. */
export function useKoreksiSaya(uid: string | undefined, enabled: boolean) {
  const key = enabled && uid ? uid : null;
  return useLanggananDaftar<KoreksiPresensi>(
    key,
    (onData, onError) => subscribeKoreksiSaya(uid!, onData, onError),
    formatKoreksiError,
  );
}
