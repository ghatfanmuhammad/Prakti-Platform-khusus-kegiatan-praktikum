import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type { Denda } from '../../src/features/pembayaran/kontrak';
import { hitungKeterlambatan, mulaiSesiMs, pecahAttendanceId } from './denda-policy';

/** Atomik: klasifikasi + maksimal satu tagihan. Retry tidak mengganti kebijakan/nominal tagihan lama. */
export async function prosesPresensi(db: Firestore, attendanceId: string) {
  const ids = pecahAttendanceId(attendanceId);
  const hadirRef = db.doc(`attendance/${attendanceId}`), dendaRef = db.doc(`denda/${attendanceId}`);
  const bebasRef = db.doc(`pembebasanDenda/${attendanceId}`);
  return db.runTransaction(async tx => {
    const [hadirSnap, dendaSnap, bebasSnap, kelasSnap, sesiSnap, izinSnap] = await Promise.all([
      tx.get(hadirRef), tx.get(dendaRef), tx.get(bebasRef), tx.get(db.doc(`classes/${ids.classId}`)),
      tx.get(db.doc(`classes/${ids.classId}/sessions/${ids.sessionId}`)),
      tx.get(db.collection('izin').where('sesiId', '==', `${ids.classId}~${ids.sessionId}`).where('praktikanId', '==', ids.praktikanId).where('status', '==', 'Disetujui')),
    ]);
    const hadir = hadirSnap.data();
    if (!hadir) return;
    if (hadir.classId !== ids.classId || hadir.sessionId !== ids.sessionId || hadir.praktikanId !== ids.praktikanId || hadir.sesiId !== `${ids.classId}~${ids.sessionId}`)
      throw new Error('Identitas presensi tidak cocok.');
    const bebas = bebasSnap.exists || !izinSnap.empty;
    const now = FieldValue.serverTimestamp();
    // A pre-existing fine is a frozen invoice: never reset pending/paid/failed, nominal, or classification.
    if (dendaSnap.exists) {
      if (bebas && dendaSnap.data()?.status !== 'dibebaskan') tx.update(dendaRef, { status: 'dibebaskan', updatedAt: now });
      if (bebas && !bebasSnap.exists) tx.create(bebasRef, { attendanceId, izinId: izinSnap.docs[0].id, createdAt: now });
      return;
    }
    const kelas = kelasSnap.data(), sesi = sesiSnap.data();
    if (!kelas || !sesi || typeof sesi.scheduleId !== 'string') throw new Error('Lab/sesi untuk klasifikasi tidak ditemukan.');
    const jadwal = (await tx.get(db.doc(`classes/${ids.classId}/schedules/${sesi.scheduleId}`))).data();
    if (!jadwal || !hadir.waktuHadir || typeof hadir.waktuHadir.toMillis !== 'function') throw new Error('Jam jadwal/waktu presensi server tidak tersedia.');
    if (!Number.isInteger(kelas.nominalDenda) || kelas.nominalDenda <= 0) throw new Error('Nominal denda Lab belum valid; perlu integrasi konfigurasi SRS-020.');
    const hasil = hadir.statusWaktu === 'tepat_waktu' || hadir.statusWaktu === 'terlambat'
      ? { statusWaktu: hadir.statusWaktu as 'tepat_waktu' | 'terlambat', menitTerlambat: hadir.menitTerlambat }
      : hitungKeterlambatan(hadir.waktuHadir.toMillis(), mulaiSesiMs(sesi.tanggal, jadwal.mulai), kelas.toleransiMenit);
    if (!Number.isInteger(hasil.menitTerlambat) || hasil.menitTerlambat < 0) throw new Error('Klasifikasi presensi tidak valid.');
    tx.update(hadirRef, hasil);
    if (bebas && !bebasSnap.exists) tx.create(bebasRef, { attendanceId, izinId: izinSnap.docs[0].id, createdAt: now });
    if (hasil.statusWaktu === 'tepat_waktu') return;
    const denda: Omit<Denda, 'id'> = {
      ...ids, attendanceId, sesiNama: `${kelas.namaPraktikum} · ${sesi.modul}`, tanggal: sesi.tanggal,
      menitTerlambat: hasil.menitTerlambat, nominal: kelas.nominalDenda,
      status: bebas ? 'dibebaskan' : 'belum_dibayar', orderIdTerakhir: null, createdAt: now, updatedAt: now,
    };
    tx.create(dendaRef, denda);
  });
}

/** Durable waiver also covers approval arriving before attendance, without fabricating attendance. */
export async function prosesIzinDisetujui(db: Firestore, izinId: string) {
  const ref = db.doc(`izin/${izinId}`);
  return db.runTransaction(async tx => {
    const izin = (await tx.get(ref)).data();
    // Read current authoritative state, never trust a stale or redelivered event payload.
    if (!izin || izin.status !== 'Disetujui') return;
    const attendanceId = `${izin.sesiId}~${izin.praktikanId}`;
    pecahAttendanceId(attendanceId);
    const bebasRef = db.doc(`pembebasanDenda/${attendanceId}`), dendaRef = db.doc(`denda/${attendanceId}`);
    const [bebas, denda] = await Promise.all([tx.get(bebasRef), tx.get(dendaRef)]);
    const now = FieldValue.serverTimestamp();
    if (!bebas.exists) tx.create(bebasRef, { attendanceId, izinId, createdAt: now });
    if (denda.exists && denda.data()?.status !== 'dibebaskan') tx.update(dendaRef, { status: 'dibebaskan', updatedAt: now });
  });
}
