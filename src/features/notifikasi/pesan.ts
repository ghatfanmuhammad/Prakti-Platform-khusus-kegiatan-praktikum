/**
 * [SRS-017] Isi push notification dan pengolahan respons Expo Push API.
 * Modul ini sengaja murni (tanpa Firebase/Expo) agar mudah diuji.
 */
import { formatTanggal } from '../../utils/date';
import { formatRupiah } from '../pembayaran/kontrak';

/** ID channel Android. Harus sama dengan channel yang dibuat saat registrasi. */
export const CHANNEL_ID = 'default';

/** Batas pesan per permintaan ke Expo Push API. */
export const BATAS_PESAN_PER_PERMINTAAN = 100;

export type DataNotifikasi =
  | { jenis: 'sesi_dibuka'; sesiId: string }
  | { jenis: 'sesi_dibuka_staf'; sesiId: string }
  | { jenis: 'jadwal_berubah'; classId: string }
  | { jenis: 'keputusan_izin'; izinId: string }
  | { jenis: 'izin_baru'; izinId: string }
  | { jenis: 'presensi_masuk'; sesiId: string }
  | { jenis: 'denda_baru'; dendaId: string }
  | { jenis: 'denda_staf'; dendaId: string }
  | { jenis: 'konfirmasi_pembayaran'; dendaId: string }
  | { jenis: 'pembayaran_berhasil' | 'pembayaran_gagal' | 'pembayaran_tertunda'; orderId: string };

export interface IsiNotifikasi {
  title: string;
  body: string;
  data: DataNotifikasi;
}

export interface PesanExpo extends IsiNotifikasi {
  to: string;
  sound: 'default';
  channelId: string;
  priority: 'high';
}

/** Ringkasan pengiriman untuk ditampilkan ke asisten. */
export interface HasilKirim {
  /** Jumlah pengguna yang seharusnya menerima. */
  penerima: number;
  terkirim: number;
  /** Pengguna yang belum mengaktifkan notifikasi (tidak punya token). */
  tanpaToken: number;
  gagal: number;
  /** Diisi bila pengiriman gagal total (mis. koneksi terputus). */
  galat?: string;
  /** true: tanpa server push; aplikasi praktikan menampilkan notifikasi lokal saat data berubah. */
  lokal?: boolean;
}

interface SesiRingkas {
  id: string;
  praktikum: string;
  kelas: string;
  tanggal: string;
  mulai: string;
  selesai: string;
  ruang: string;
  modul?: string;
  topik: string | null;
}

export function pesanSesiDibuka(sesi: SesiRingkas): IsiNotifikasi {
  const materi = sesi.topik || sesi.modul;
  return {
    title: 'Sesi praktikum dibuka',
    body:
      `${sesi.praktikum} · Kelas ${sesi.kelas}${materi ? ` (${materi})` : ''} sudah dibuka di ${sesi.ruang}, ` +
      `${sesi.mulai}–${sesi.selesai}. Segera lakukan presensi.`,
    data: { jenis: 'sesi_dibuka', sesiId: sesi.id },
  };
}

export function pesanSesiDibukaStaf(sesi: SesiRingkas): IsiNotifikasi {
  const materi = sesi.topik || sesi.modul;
  return {
    title: 'Sesi praktikum dibuka',
    body:
      `${sesi.praktikum} · Kelas ${sesi.kelas}${materi ? ` (${materi})` : ''} sedang berlangsung di ${sesi.ruang}, ` +
      `${sesi.mulai}–${sesi.selesai}.`,
    data: { jenis: 'sesi_dibuka_staf', sesiId: sesi.id },
  };
}

interface KelasRingkas {
  id: string;
  namaPraktikum: string;
  kode: string;
}

interface JadwalRingkas {
  hari: string;
  mulai: string;
  selesai: string;
  ruangan: string;
  labId?: string;
}

export function pesanJadwalBerubah(kelas: KelasRingkas, jadwal: JadwalRingkas): IsiNotifikasi {
  return {
    title: 'Jadwal praktikum berubah',
    body:
      `${kelas.namaPraktikum} · Kelas ${kelas.kode} kini dijadwalkan setiap ${jadwal.hari}, ` +
      `${jadwal.mulai}–${jadwal.selesai} di ${jadwal.ruangan}.`,
    data: { jenis: 'jadwal_berubah', classId: kelas.id },
  };
}

export function pesanSesiDijadwalUlang(
  kelas: KelasRingkas,
  sesi: { modul: string; tanggal: string },
  jadwal: JadwalRingkas,
): IsiNotifikasi {
  return {
    title: 'Jadwal sesi berubah',
    body:
      `${kelas.namaPraktikum} · Kelas ${kelas.kode}: sesi "${sesi.modul}" dipindah ke ` +
      `${formatTanggal(sesi.tanggal)}, ${jadwal.mulai}–${jadwal.selesai} di ${jadwal.ruangan}.`,
    data: { jenis: 'jadwal_berubah', classId: kelas.id },
  };
}

export function pesanKeputusanIzin(izin: {
  id: string;
  sesiNama: string;
  status: 'Disetujui' | 'Ditolak';
  reviewedBy: string;
}): IsiNotifikasi {
  const disetujui = izin.status === 'Disetujui';
  return {
    title: disetujui ? 'Izin disetujui' : 'Izin ditolak',
    body: `Pengajuan izin untuk ${izin.sesiNama} ${disetujui ? 'disetujui' : 'ditolak'} oleh ${izin.reviewedBy}.`,
    data: { jenis: 'keputusan_izin', izinId: izin.id },
  };
}

export function pesanIzinBaru(izin: {
  id: string;
  praktikanNama: string;
  sesiNama: string;
}): IsiNotifikasi {
  return {
    title: 'Pengajuan izin baru',
    body: `${izin.praktikanNama} mengajukan izin untuk ${izin.sesiNama}.`,
    data: { jenis: 'izin_baru', izinId: izin.id },
  };
}

export function pesanPresensiMasuk(presensi: {
  sesiId: string;
  praktikanNama: string;
  sesiNama: string;
  statusWaktu?: string;
  menitTerlambat?: number;
}): IsiNotifikasi {
  const terlambat = presensi.statusWaktu === 'terlambat';
  return {
    title: terlambat ? 'Presensi terlambat' : 'Presensi masuk',
    body: terlambat
      ? `${presensi.praktikanNama} presensi terlambat ${presensi.menitTerlambat ?? 0} menit pada ${presensi.sesiNama}.`
      : `${presensi.praktikanNama} melakukan presensi pada ${presensi.sesiNama}.`,
    data: { jenis: 'presensi_masuk', sesiId: presensi.sesiId },
  };
}

// ---------- SRS-029: denda & pembayaran (dikirim oleh trigger server) ----------

export function pesanDendaBaru(denda: { id: string; sesiNama: string; menitTerlambat: number; nominal: number }): IsiNotifikasi {
  return {
    title: 'Tagihan denda baru',
    body:
      `Kamu terlambat ${denda.menitTerlambat} menit pada ${denda.sesiNama}. ` +
      `Denda ${formatRupiah(denda.nominal)} dapat dibayar di menu Tagihan.`,
    data: { jenis: 'denda_baru', dendaId: denda.id },
  };
}

export function pesanKonfirmasiPembayaran(denda: {
  id: string;
  praktikanNama: string;
  sesiNama: string;
  nominal: number;
}): IsiNotifikasi {
  return {
    title: 'Konfirmasi pembayaran denda',
    body: `${denda.praktikanNama} mengajukan pembayaran denda ${formatRupiah(denda.nominal)} untuk ${denda.sesiNama}. Konfirmasi di Dashboard.`,
    data: { jenis: 'konfirmasi_pembayaran', dendaId: denda.id },
  };
}

export function pesanDendaStaf(denda: {
  id: string;
  praktikanNama: string;
  sesiNama: string;
  menitTerlambat: number;
  nominal: number;
}): IsiNotifikasi {
  return {
    title: 'Tagihan denda baru',
    body: `${denda.praktikanNama} terlambat ${denda.menitTerlambat} menit pada ${denda.sesiNama} (${formatRupiah(denda.nominal)}).`,
    data: { jenis: 'denda_staf', dendaId: denda.id },
  };
}

export type JenisNotifikasiPembayaran = 'pembayaran_berhasil' | 'pembayaran_gagal' | 'pembayaran_tertunda';

export function pesanPembayaran(
  jenis: JenisNotifikasiPembayaran,
  bayar: { orderId: string; sesiNama: string; nominal: number },
): IsiNotifikasi {
  const nominal = formatRupiah(bayar.nominal);
  const isi: Record<JenisNotifikasiPembayaran, { title: string; body: string }> = {
    pembayaran_berhasil: {
      title: 'Pembayaran berhasil',
      body: `Pembayaran denda ${nominal} untuk ${bayar.sesiNama} sudah diterima. Tagihan lunas.`,
    },
    pembayaran_gagal: {
      title: 'Pembayaran gagal',
      body: `Pembayaran denda ${nominal} untuk ${bayar.sesiNama} gagal atau kedaluwarsa. Kamu bisa membayar ulang di menu Tagihan.`,
    },
    pembayaran_tertunda: {
      title: 'Selesaikan pembayaran',
      body: `Pembayaran denda ${nominal} untuk ${bayar.sesiNama} menunggu penyelesaian. Selesaikan sebelum batas waktunya.`,
    },
  };
  return { ...isi[jenis], data: { jenis, orderId: bayar.orderId } };
}

/**
 * Notifikasi apa yang perlu dikirim saat dokumen pembayaran berubah. Hanya transisi yang memicu,
 * sehingga notifikasi Midtrans ganda (tanpa perubahan) tidak mengirim ulang.
 */
export function jenisNotifikasiPembayaran(
  sebelum: { status: string; statusMidtrans: string | null },
  sesudah: { status: string; statusMidtrans: string | null },
): JenisNotifikasiPembayaran | null {
  if (sesudah.status === 'success' && sebelum.status !== 'success') return 'pembayaran_berhasil';
  if (sesudah.status === 'failed' && sebelum.status !== 'failed') return 'pembayaran_gagal';
  // Pending dari Midtrans = praktikan sudah memilih metode (mis. VA) dan perlu menyelesaikannya.
  if (sesudah.status === 'pending' && sesudah.statusMidtrans === 'pending' && sebelum.statusMidtrans !== 'pending') {
    return 'pembayaran_tertunda';
  }
  return null;
}

/** Apakah jadwal berubah dari sisi praktikan (hari, jam, atau ruangan). */
export function jadwalBerubah(sebelum: JadwalRingkas, sesudah: JadwalRingkas): boolean {
  return (
    sebelum.hari !== sesudah.hari ||
    sebelum.mulai !== sesudah.mulai ||
    sebelum.selesai !== sesudah.selesai ||
    sebelum.ruangan !== sesudah.ruangan ||
    (sebelum.labId ?? '') !== (sesudah.labId ?? '')
  );
}

/** Apakah sesi dipindah ke tanggal atau jadwal (slot waktu) lain. */
export function sesiDijadwalUlang(
  sebelum: { tanggal: string; scheduleId: string },
  sesudah: { tanggal: string; scheduleId: string },
): boolean {
  return sebelum.tanggal !== sesudah.tanggal || sebelum.scheduleId !== sesudah.scheduleId;
}

/** Token Expo push yang sah, mis. ExponentPushToken[xxxx]. */
export function tokenValid(token: unknown): token is string {
  return typeof token === 'string' && /^Expo(nent)?PushToken\[[^\]]{1,200}\]$/.test(token);
}

/** Satu pesan per token (duplikat dibuang), dipotong per 100 sesuai batas Expo. */
export function susunPesan(tokens: string[], isi: IsiNotifikasi): PesanExpo[][] {
  const unik = [...new Set(tokens.filter(tokenValid))];
  const pesan = unik.map<PesanExpo>((to) => ({
    to,
    ...isi,
    sound: 'default',
    channelId: CHANNEL_ID,
    priority: 'high',
  }));
  const potongan: PesanExpo[][] = [];
  for (let i = 0; i < pesan.length; i += BATAS_PESAN_PER_PERMINTAAN) {
    potongan.push(pesan.slice(i, i + BATAS_PESAN_PER_PERMINTAAN));
  }
  return potongan;
}

type Tiket = { status?: string; message?: string; details?: { error?: string } };

/**
 * Menghitung tiket dari respons Expo. Tiket 'ok' berarti Expo menerima pesan;
 * tiket 'error' (mis. DeviceNotRegistered) dihitung gagal.
 */
export function hitungTiket(respons: unknown, jumlahPesan: number): { terkirim: number; gagal: number } {
  const data = (respons as { data?: unknown } | null)?.data;
  const tiket: Tiket[] = Array.isArray(data) ? data : data ? [data as Tiket] : [];
  const terkirim = tiket.slice(0, jumlahPesan).filter((t) => t?.status === 'ok').length;
  return { terkirim, gagal: jumlahPesan - terkirim };
}

/** Kalimat ringkas hasil pengiriman untuk toast asisten. */
export function ringkasHasil(hasil: HasilKirim, sebutan = 'praktikan'): string {
  if (hasil.lokal) return `${sebutan[0].toUpperCase()}${sebutan.slice(1)} mendapat notifikasi di aplikasi PRAKTI saat perubahan ini diterima.`;
  if (hasil.galat) return hasil.terkirim > 0
    ? `Expo menerima ${hasil.terkirim} notifikasi; sebagian gagal: ${hasil.galat}`
    : `Notifikasi gagal dikirim: ${hasil.galat}`;
  if (hasil.penerima === 0) return `Belum ada ${sebutan} yang dapat diberi notifikasi.`;
  if (hasil.terkirim === hasil.penerima) {
    return hasil.penerima === 1
      ? `Notifikasi terkirim ke ${sebutan}.`
      : `Notifikasi terkirim ke ${hasil.penerima} ${sebutan}.`;
  }
  const catatan = [
    hasil.tanpaToken ? `${hasil.tanpaToken} belum mengaktifkan notifikasi` : null,
    hasil.gagal ? `${hasil.gagal} gagal` : null,
  ].filter(Boolean);
  return `Notifikasi terkirim ke ${hasil.terkirim} dari ${hasil.penerima} ${sebutan} (${catatan.join(', ')}).`;
}
