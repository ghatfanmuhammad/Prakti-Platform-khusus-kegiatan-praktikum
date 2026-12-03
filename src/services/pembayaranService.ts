/**
 * [SRS-027–030] Tagihan & pembayaran denda tanpa server (Firebase paket gratis).
 *
 * Alur pembayaran manual:
 *   1. Praktikan membayar langsung ke Aslab, lalu menekan "Saya sudah bayar"
 *      → pembayaran/{orderId} berstatus `pending`, denda berstatus `pending`.
 *   2. Aslab pemilik Lab mengonfirmasi → pembayaran `success` + denda `lunas`,
 *      atau menolak → pembayaran `failed` + denda `gagal` (praktikan bisa mengajukan lagi).
 *   Aslab juga bisa langsung menandai lunas tagihan yang dibayar tunai tanpa pengajuan.
 * Setiap transisi diperiksa Security Rules sehingga status tidak bisa dilompati.
 */
import { collection, doc, onSnapshot, query, runTransaction, serverTimestamp, where, type Timestamp } from 'firebase/firestore';

import { buatOrderId } from '../features/pembayaran/kebijakanDenda';
import type { Denda, Pembayaran } from '../features/pembayaran/kontrak';
import { auth, db } from './firebase';

export interface HasilLangganan<T> {
  daftar: T[];
  dariCache: boolean;
}

const milidetik = (ts: unknown): number => (ts as Timestamp | null | undefined)?.toMillis?.() ?? 0;

export function subscribeDenda(
  praktikanId: string,
  onData: (hasil: HasilLangganan<Denda>) => void,
  onError: (err: unknown) => void,
) {
  const q = query(collection(db, 'denda'), where('praktikanId', '==', praktikanId));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      const daftar = snap.docs.map((d) => ({ ...(d.data() as Omit<Denda, 'id'>), id: d.id }));
      // Urutkan di klien agar tidak memerlukan indeks gabungan.
      daftar.sort((a, b) => b.tanggal.localeCompare(a.tanggal) || milidetik(b.createdAt) - milidetik(a.createdAt));
      onData({ daftar, dariCache: snap.metadata.fromCache });
    },
    onError,
  );
}

export function subscribeDendaKelas(
  classIds: string[],
  onData: (hasil: HasilLangganan<Denda>) => void,
  onError: (err: unknown) => void,
) {
  const ids = [...new Set(classIds)];
  if (!ids.length) {
    onData({ daftar: [], dariCache: false });
    return () => {};
  }
  const hasilPerKelas = new Map<string, HasilLangganan<Denda>>();
  const stops = ids.map((classId) => {
    const q = query(collection(db, 'denda'), where('classId', '==', classId));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const daftar = snap.docs.map((d) => ({ ...(d.data() as Omit<Denda, 'id'>), id: d.id }));
        hasilPerKelas.set(classId, { daftar, dariCache: snap.metadata.fromCache });
        if (hasilPerKelas.size === ids.length) {
          const semua = [...hasilPerKelas.values()].flatMap((h) => h.daftar);
          semua.sort((a, b) => b.tanggal.localeCompare(a.tanggal) || milidetik(b.createdAt) - milidetik(a.createdAt));
          onData({ daftar: semua, dariCache: [...hasilPerKelas.values()].some((h) => h.dariCache) });
        }
      },
      onError,
    );
  });
  return () => stops.forEach((stop) => stop());
}

export function subscribePembayaran(
  praktikanId: string,
  onData: (hasil: HasilLangganan<Pembayaran>) => void,
  onError: (err: unknown) => void,
) {
  const q = query(collection(db, 'pembayaran'), where('praktikanId', '==', praktikanId));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      const daftar = snap.docs.map((d) => d.data() as Pembayaran);
      daftar.sort((a, b) => milidetik(b.createdAt) - milidetik(a.createdAt));
      onData({ daftar, dariCache: snap.metadata.fromCache });
    },
    onError,
  );
}

function galat(pesan: string, code = 'failed-precondition') {
  return Object.assign(new Error(pesan), { code });
}

/** Isi dokumen pembayaran yang disalin dari tagihan (dicek sama persis oleh Security Rules). */
function dataPembayaran(orderId: string, dendaId: string, denda: Omit<Denda, 'id'>, status: Pembayaran['status']) {
  const sekarang = serverTimestamp();
  return {
    orderId,
    dendaId,
    praktikanId: denda.praktikanId,
    classId: denda.classId,
    sesiNama: denda.sesiNama,
    tanggalTagihan: denda.tanggal,
    nominal: denda.nominal,
    status,
    statusMidtrans: null,
    metode: 'manual',
    redirectUrl: null,
    kedaluwarsaPada: 0,
    createdAt: sekarang,
    updatedAt: sekarang,
    ...(status === 'success' ? { dibayarPada: sekarang } : {}),
  };
}

/** Praktikan memberi tahu Aslab bahwa denda sudah dibayar; menunggu konfirmasi Aslab. */
export async function ajukanPembayaran(dendaId: string): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw galat('Sesi login berakhir. Silakan masuk lagi.', 'unauthenticated');
  const dendaRef = doc(db, 'denda', dendaId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(dendaRef);
    const denda = snap.data() as Omit<Denda, 'id'> | undefined;
    if (!denda || denda.praktikanId !== uid) throw galat('Tagihan tidak ditemukan.', 'not-found');
    if (denda.status === 'pending') throw galat('Pembayaran ini sudah diajukan dan sedang menunggu konfirmasi Aslab.');
    if (denda.status !== 'belum_dibayar' && denda.status !== 'gagal') throw galat('Tagihan ini tidak perlu dibayar lagi.');
    const orderId = buatOrderId(dendaId, Date.now());
    tx.set(doc(db, 'pembayaran', orderId), dataPembayaran(orderId, dendaId, denda, 'pending'));
    tx.update(dendaRef, { status: 'pending', orderIdTerakhir: orderId, updatedAt: serverTimestamp() });
    return orderId;
  });
}

/**
 * Aslab pemilik Lab mengonfirmasi pembayaran.
 * - 'lunas': tagihan menjadi lunas (pengajuan yang menunggu disetujui, atau pembayaran tunai langsung).
 * - 'tolak': hanya untuk pengajuan yang menunggu; praktikan dapat mengajukan ulang.
 */
export async function konfirmasiPembayaran(dendaId: string, keputusan: 'lunas' | 'tolak'): Promise<void> {
  if (!auth.currentUser) throw galat('Sesi login berakhir. Silakan masuk lagi.', 'unauthenticated');
  const dendaRef = doc(db, 'denda', dendaId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(dendaRef);
    const denda = snap.data() as Omit<Denda, 'id'> | undefined;
    if (!denda) throw galat('Tagihan tidak ditemukan.', 'not-found');
    const menunggu = denda.status === 'pending' && !!denda.orderIdTerakhir;
    const bayarRef = menunggu ? doc(db, 'pembayaran', denda.orderIdTerakhir!) : null;
    const bayar = bayarRef ? (await tx.get(bayarRef)).data() as Pembayaran | undefined : undefined;
    const sekarang = serverTimestamp();

    if (keputusan === 'tolak') {
      if (!bayarRef || bayar?.status !== 'pending') throw galat('Tidak ada pengajuan pembayaran yang menunggu.');
      tx.update(bayarRef, { status: 'failed', updatedAt: sekarang });
      tx.update(dendaRef, { status: 'gagal', updatedAt: sekarang });
      return;
    }

    if (bayarRef && bayar?.status === 'pending') {
      tx.update(bayarRef, { status: 'success', dibayarPada: sekarang, updatedAt: sekarang });
      tx.update(dendaRef, { status: 'lunas', updatedAt: sekarang });
      return;
    }
    if (!['belum_dibayar', 'gagal', 'pending'].includes(denda.status)) throw galat('Tagihan ini sudah selesai.');
    // Pembayaran tunai tanpa pengajuan: catat sebagai pembayaran berhasil agar muncul di riwayat praktikan.
    const orderId = buatOrderId(dendaId, Date.now());
    tx.set(doc(db, 'pembayaran', orderId), dataPembayaran(orderId, dendaId, denda, 'success'));
    tx.update(dendaRef, { status: 'lunas', orderIdTerakhir: orderId, updatedAt: sekarang });
  });
}

export function formatPembayaranError(err: unknown): string {
  const e = err as { code?: string; message?: string } | null;
  const kode = e?.code?.replace(/^firestore\//, '');
  if (kode === 'failed-precondition' || kode === 'not-found') return e?.message ?? 'Tagihan tidak dapat diproses.';
  if (kode === 'unauthenticated') return 'Sesi login berakhir. Silakan masuk lagi.';
  if (kode === 'permission-denied') return 'Akses ditolak. Muat ulang tagihan lalu coba lagi.';
  if (kode === 'unavailable') return 'Tidak ada koneksi internet. Coba lagi setelah tersambung.';
  return 'Pembayaran gagal diproses. Periksa koneksi lalu coba lagi.';
}

export function formatMuatError(err: unknown): string {
  const kode = (err as { code?: string })?.code;
  if (kode === 'permission-denied') return 'Akses data tagihan ditolak.';
  if (kode === 'unavailable') return 'Tidak ada koneksi internet.';
  return 'Data tagihan gagal dimuat.';
}
