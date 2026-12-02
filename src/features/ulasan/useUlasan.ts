import { useLanggananDaftar } from '../presensi/useKoreksi';
import {
  formatUlasanError,
  subscribeUlasanSaya,
  subscribeUlasanSesi,
  type UlasanPraktikum,
} from './ulasan';

/** Ulasan pada satu sesi (untuk staf Lab). Nonaktif di mode demo. */
export function useUlasanSesi(sesi: { id: string; classId?: string } | undefined, enabled: boolean) {
  const key = enabled && sesi?.classId ? sesi.id : null;
  return useLanggananDaftar<UlasanPraktikum>(
    key,
    (onData, onError) => subscribeUlasanSesi({ id: sesi!.id, classId: sesi!.classId }, onData, onError),
    formatUlasanError,
  );
}

/** Ulasan milik praktikan yang sedang masuk. Nonaktif di mode demo. */
export function useUlasanSaya(uid: string | undefined, enabled: boolean) {
  const key = enabled && uid ? uid : null;
  return useLanggananDaftar<UlasanPraktikum>(
    key,
    (onData, onError) => subscribeUlasanSaya(uid!, onData, onError),
    formatUlasanError,
  );
}
