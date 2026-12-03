/**
 * [SRS-017/SRS-029] Deteksi perubahan data untuk notifikasi lokal (tanpa server push).
 *
 * Aplikasi menyimpan ringkasan keadaan terakhir yang sudah dilihat. Setiap kali data
 * Firestore berubah, keadaan baru dibandingkan dengan yang lama dan hanya TRANSISI yang memicu
 * notifikasi. Keadaan pertama hanya dijadikan acuan sehingga tidak ada banjir notifikasi saat
 * pertama kali masuk. Modul ini murni (tanpa Firebase/Expo) agar mudah diuji.
 */
import {
  jadwalBerubah,
  pesanDendaBaru,
  pesanDendaStaf,
  pesanIzinBaru,
  pesanJadwalBerubah,
  pesanKeputusanIzin,
  pesanKonfirmasiPembayaran,
  pesanPembayaran,
  pesanPresensiMasuk,
  pesanSesiDibuka,
  pesanSesiDibukaStaf,
  pesanSesiDijadwalUlang,
  sesiDijadwalUlang,
  type IsiNotifikasi,
} from './pesan';

interface KelasPantau { id: string; namaPraktikum: string; kode: string }
interface JadwalPantau { hari: string; mulai: string; selesai: string; ruangan: string; labId?: string }

export interface DataPantau {
  /** Kunci `${classId}~${scheduleId}`. */
  jadwal: Record<string, JadwalPantau & { kelas: KelasPantau }>;
  /** Kunci `${classId}~${sessionId}` (sama dengan sesiId presensi). */
  sesi: Record<string, { status: string; tanggal: string; scheduleId: string; modul: string; topik: string | null; kelas: KelasPantau }>;
  izin: Record<string, { status: string; sesiNama: string; praktikanNama?: string; reviewedBy?: string }>;
  denda: Record<string, { status: string; sesiNama: string; praktikanNama?: string; menitTerlambat: number; nominal: number }>;
  pembayaran: Record<string, { status: string; sesiNama: string; nominal: number }>;
  presensi?: Record<string, { sesiId: string; praktikanNama: string; sesiNama: string; statusWaktu?: string; menitTerlambat?: number }>;
}

/** Ringkasan yang disimpan di perangkat: hanya field yang dibandingkan. */
export interface KeadaanPantau {
  jadwal?: Record<string, JadwalPantau>;
  sesi?: Record<string, { status: string; tanggal: string; scheduleId: string }>;
  izin?: Record<string, string>;
  denda?: Record<string, string>;
  pembayaran?: Record<string, string>;
  presensi?: Record<string, string>;
}

export function ringkasKeadaan(data: DataPantau): KeadaanPantau {
  const peta = <T, R>(obj: Record<string, T>, f: (v: T) => R) =>
    Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, f(v)]));
  return {
    jadwal: peta(data.jadwal, ({ hari, mulai, selesai, ruangan, labId }) => ({ hari, mulai, selesai, ruangan, ...(labId ? { labId } : {}) })),
    sesi: peta(data.sesi, ({ status, tanggal, scheduleId }) => ({ status, tanggal, scheduleId })),
    izin: peta(data.izin, (v) => v.status),
    denda: peta(data.denda, (v) => v.status),
    pembayaran: peta(data.pembayaran, (v) => v.status),
    ...(data.presensi ? { presensi: peta(data.presensi, (v) => v.statusWaktu ?? 'hadir') } : {}),
  };
}

/** Notifikasi yang perlu ditampilkan untuk praktikan dari `lama` ke `data`. */
export function deteksiPerubahan(lama: KeadaanPantau | null, data: DataPantau): IsiNotifikasi[] {
  if (!lama) return [];
  const hasil: IsiNotifikasi[] = [];

  if (lama.jadwal) {
    for (const [id, j] of Object.entries(data.jadwal)) {
      const sebelum = lama.jadwal[id];
      if (sebelum && jadwalBerubah(sebelum, j)) hasil.push(pesanJadwalBerubah(j.kelas, j));
    }
  }

  if (lama.sesi) {
    for (const [id, s] of Object.entries(data.sesi)) {
      const sebelum = lama.sesi[id];
      const jadwal = data.jadwal[`${id.split('~')[0]}~${s.scheduleId}`];
      if (s.status === 'dibuka' && sebelum?.status !== 'dibuka' && jadwal) {
        hasil.push(pesanSesiDibuka({
          id, praktikum: s.kelas.namaPraktikum, kelas: s.kelas.kode, tanggal: s.tanggal,
          mulai: jadwal.mulai, selesai: jadwal.selesai, ruang: jadwal.ruangan, modul: s.modul, topik: s.topik,
        }));
      } else if (sebelum && jadwal && sesiDijadwalUlang(sebelum, s)) {
        hasil.push(pesanSesiDijadwalUlang(s.kelas, s, jadwal));
      }
    }
  }

  if (lama.izin) {
    for (const [id, izin] of Object.entries(data.izin)) {
      const sebelum = lama.izin[id];
      if ((izin.status === 'Disetujui' || izin.status === 'Ditolak') && (sebelum === undefined || sebelum === 'Menunggu')) {
        hasil.push(pesanKeputusanIzin({ id, sesiNama: izin.sesiNama, status: izin.status, reviewedBy: izin.reviewedBy ?? 'asisten' }));
      }
    }
  }

  if (lama.denda) {
    for (const [id, d] of Object.entries(data.denda)) {
      if (lama.denda[id] === undefined && d.status === 'belum_dibayar') hasil.push(pesanDendaBaru({ id, ...d }));
    }
  }

  if (lama.pembayaran) {
    for (const [orderId, p] of Object.entries(data.pembayaran)) {
      const sebelum = lama.pembayaran[orderId];
      if (sebelum === p.status) continue;
      if (p.status === 'success') hasil.push(pesanPembayaran('pembayaran_berhasil', { orderId, ...p }));
      else if (p.status === 'failed' && sebelum !== undefined) hasil.push(pesanPembayaran('pembayaran_gagal', { orderId, ...p }));
    }
  }
  return hasil;
}

/** Notifikasi yang perlu ditampilkan untuk Asprak atau Aslab dari `lama` ke `data`. */
export function deteksiPerubahanStaf(
  role: 'asprak' | 'aslab',
  lama: KeadaanPantau | null,
  data: DataPantau,
): IsiNotifikasi[] {
  if (!lama) return [];
  const hasil: IsiNotifikasi[] = [];

  if (lama.izin) {
    for (const [id, izin] of Object.entries(data.izin)) {
      const sebelum = lama.izin[id];
      if (sebelum === undefined && izin.status === 'Menunggu') {
        hasil.push(pesanIzinBaru({
          id,
          praktikanNama: izin.praktikanNama ?? 'Praktikan',
          sesiNama: izin.sesiNama,
        }));
      }
    }
  }

  if (role === 'asprak') {
    if (lama.jadwal) {
      for (const [id, j] of Object.entries(data.jadwal)) {
        const sebelum = lama.jadwal[id];
        if (sebelum && jadwalBerubah(sebelum, j)) hasil.push(pesanJadwalBerubah(j.kelas, j));
      }
    }
    if (lama.sesi) {
      for (const [id, s] of Object.entries(data.sesi)) {
        const sebelum = lama.sesi[id];
        const jadwal = data.jadwal[`${id.split('~')[0]}~${s.scheduleId}`];
        if (sebelum && jadwal && sesiDijadwalUlang(sebelum, s)) {
          hasil.push(pesanSesiDijadwalUlang(s.kelas, s, jadwal));
        }
      }
    }
    if (lama.presensi && data.presensi) {
      for (const [id, p] of Object.entries(data.presensi)) {
        if (lama.presensi[id] === undefined) {
          hasil.push(pesanPresensiMasuk(p));
        }
      }
    }
    return hasil;
  }

  // Aslab: pengajuan pembayaran denda (pending), tagihan denda baru, serta pembukaan sesi di Lab miliknya.
  if (lama.denda) {
    for (const [id, d] of Object.entries(data.denda)) {
      const sebelum = lama.denda[id];
      const praktikanNama = d.praktikanNama ?? 'Praktikan';
      if (d.status === 'pending' && sebelum !== 'pending') {
        hasil.push(pesanKonfirmasiPembayaran({ id, praktikanNama, sesiNama: d.sesiNama, nominal: d.nominal }));
      } else if (sebelum === undefined && d.status === 'belum_dibayar') {
        hasil.push(pesanDendaStaf({ id, praktikanNama, sesiNama: d.sesiNama, menitTerlambat: d.menitTerlambat, nominal: d.nominal }));
      }
    }
  }

  if (lama.sesi) {
    for (const [id, s] of Object.entries(data.sesi)) {
      const sebelum = lama.sesi[id];
      const jadwal = data.jadwal[`${id.split('~')[0]}~${s.scheduleId}`];
      if (s.status === 'dibuka' && sebelum && sebelum.status !== 'dibuka' && jadwal) {
        hasil.push(pesanSesiDibukaStaf({
          id, praktikum: s.kelas.namaPraktikum, kelas: s.kelas.kode, tanggal: s.tanggal,
          mulai: jadwal.mulai, selesai: jadwal.selesai, ruang: jadwal.ruangan, modul: s.modul, topik: s.topik,
        }));
      }
    }
  }

  return hasil;
}
