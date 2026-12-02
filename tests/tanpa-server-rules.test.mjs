// Denda, pembebasan, dan pembayaran manual tanpa Cloud Functions (Firebase paket Spark).
// Memakai kode layanan produksi terhadap Firestore Emulator dan firestore.rules.
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as firestore from 'firebase/firestore';
import { doc, getDoc, getDocs, setDoc, updateDoc, collection, query, where, Timestamp, serverTimestamp, writeBatch } from 'firebase/firestore';
import { fixture, address, denied, emulatorOnly as options } from './helpers/rules-fixture.mjs';

const f = fixture('demo-prakti-tanpa-server');
const load = createRequire(import.meta.url)('./helpers/load-typescript.cjs');
const src = (p) => fileURLToPath(new URL(`../src/${p}`, import.meta.url));
const layanan = (file, db, uid) => load(src(file), { 'firebase/firestore': firestore, './firebase': { db, auth: { currentUser: { uid } } } });

let admin, student, other, staff, lab, lab2;
// Sesi 2026-11-30 jam 08:00 WIB = 01:00Z; toleransi 10 menit → batas 01:10:00Z.
const BATAS = Date.parse('2026-11-30T01:10:00Z');
const ts = (ms) => Timestamp.fromMillis(ms);

before(async () => {
  if (!address) return;
  admin = await f.start();
  await f.users(admin, { student: 'praktikan', other: 'praktikan', staff: 'asprak', lab: 'aslab', lab2: 'aslab' });
  const now = Timestamp.now();
  const batch = writeBatch(admin);
  batch.set(doc(admin, 'classes/a'), { aslabUid: 'lab', kode: 'A', namaPraktikum: 'Basis Data', toleransiMenit: 10, nominalDenda: 5000, participantCount: 2, scheduleCount: 1, sessionCount: 4, createdAt: now, updatedAt: now });
  batch.set(doc(admin, 'classes/a/schedules/j'), { hari: 'Senin', mulai: '08:00', selesai: '10:00', ruangan: 'Lab', sessionCount: 4, createdAt: now, updatedAt: now });
  for (const s of ['s1', 's2', 's3', 's4', 's5']) {
    batch.set(doc(admin, `classes/a/sessions/${s}`), { scheduleId: 'j', tanggal: '2026-11-30', modul: s.toUpperCase(), keterangan: '', asistenId: 'staff', status: 'ditutup', topik: null, createdAt: now, updatedAt: now });
  }
  batch.set(doc(admin, 'classes/nopolicy'), { aslabUid: 'lab', kode: 'N', namaPraktikum: 'Tanpa Kebijakan', participantCount: 1, scheduleCount: 1, sessionCount: 1, createdAt: now, updatedAt: now });
  batch.set(doc(admin, 'classes/nopolicy/schedules/j'), { hari: 'Senin', mulai: '08:00', selesai: '10:00', ruangan: 'Lab', sessionCount: 1, createdAt: now, updatedAt: now });
  batch.set(doc(admin, 'classes/nopolicy/sessions/s1'), { scheduleId: 'j', tanggal: '2026-11-30', modul: 'M', keterangan: '', asistenId: 'staff', status: 'ditutup', topik: null, createdAt: now, updatedAt: now });
  batch.set(doc(admin, 'pengampu/a~staff'), { classId: 'a', uid: 'staff' });
  for (const uid of ['student', 'other']) batch.set(doc(admin, `participants/a~${uid}`), { classId: 'a', uid, nama: uid, nim: '001' });
  batch.set(doc(admin, 'participants/nopolicy~student'), { classId: 'nopolicy', uid: 'student', nama: 'student', nim: '001' });
  await batch.commit();
  student = f.client('student'); other = f.client('other'); staff = f.client('staff'); lab = f.client('lab'); lab2 = f.client('lab2');
});
after(() => f.close());

async function hadir(classId, sessionId, uid, ms) {
  await setDoc(doc(admin, `attendance/${classId}~${sessionId}~${uid}`), {
    classId, sessionId, sesiId: `${classId}~${sessionId}`, praktikanId: uid, kode: '1234', waktuHadir: ts(ms),
  });
}

test('praktikan classifies own on-time attendance; values are recomputed by rules from server time', options, async () => {
  await hadir('a', 's1', 'student', BATAS); // tepat di batas toleransi
  const id = 'a~s1~student';
  await denied(updateDoc(doc(student, `attendance/${id}`), { statusWaktu: 'terlambat', menitTerlambat: 1 }));
  await denied(updateDoc(doc(other, `attendance/${id}`), { statusWaktu: 'tepat_waktu', menitTerlambat: 0 }));
  assert.equal(await layanan('services/dendaService.ts', student, 'student').klasifikasiPresensi(id), 'tepat_waktu');
  assert.deepEqual((({ statusWaktu, menitTerlambat }) => ({ statusWaktu, menitTerlambat }))((await getDoc(doc(admin, `attendance/${id}`))).data()), { statusWaktu: 'tepat_waktu', menitTerlambat: 0 });
  assert.equal((await getDoc(doc(admin, `denda/${id}`))).exists(), false);
  // Klasifikasi hanya sekali.
  await denied(updateDoc(doc(student, `attendance/${id}`), { statusWaktu: 'tepat_waktu', menitTerlambat: 0 }));
  assert.equal(await layanan('services/dendaService.ts', student, 'student').klasifikasiPresensi(id), 'sudah');
});

test('late attendance creates exactly one invoice with Lab nominal; forged minutes, nominal or missing invoice are denied', options, async () => {
  await hadir('a', 's2', 'student', BATAS + 2 * 60000 + 30500); // 2 menit 30,5 detik → 3 menit
  const id = 'a~s2~student';
  const tagihan = (o = {}) => ({ praktikanId: 'student', classId: 'a', sessionId: 's2', attendanceId: id, sesiNama: 'Basis Data · S2', tanggal: '2026-11-30',
    menitTerlambat: 3, nominal: 5000, status: 'belum_dibayar', orderIdTerakhir: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...o });
  const tulis = (db, o, m = 3) => { const b = writeBatch(db); b.update(doc(db, `attendance/${id}`), { statusWaktu: 'terlambat', menitTerlambat: m }); b.set(doc(db, `denda/${id}`), tagihan({ menitTerlambat: m, ...o })); return b.commit(); };
  await denied(updateDoc(doc(student, `attendance/${id}`), { statusWaktu: 'terlambat', menitTerlambat: 3 })); // tanpa tagihan
  await denied(tulis(student, {}, 2));
  await denied(tulis(student, { nominal: 1 }));
  await denied(tulis(student, { status: 'lunas' }));
  await denied(tulis(other, {}));
  assert.equal(await layanan('services/dendaService.ts', student, 'student').klasifikasiPresensi(id), 'terlambat');
  const denda = (await getDoc(doc(admin, `denda/${id}`))).data();
  assert.equal(denda.menitTerlambat, 3); assert.equal(denda.nominal, 5000); assert.equal(denda.status, 'belum_dibayar');
  await denied(setDoc(doc(student, `denda/${id}`), tagihan()));
});

test('assigned Asprak can complete a pending classification; Lab without fine policy is postponed', options, async () => {
  await hadir('a', 's3', 'other', BATAS + 60000 * 15);
  assert.equal(await layanan('services/dendaService.ts', staff, 'staff').klasifikasiPresensi('a~s3~other'), 'terlambat');
  assert.equal((await getDoc(doc(admin, 'denda/a~s3~other'))).data().menitTerlambat, 15);
  await hadir('nopolicy', 's1', 'student', BATAS + 60000 * 30);
  assert.equal(await layanan('services/dendaService.ts', student, 'student').klasifikasiPresensi('nopolicy~s1~student'), 'kebijakan_belum_lengkap');
  assert.equal((await getDoc(doc(admin, 'attendance/nopolicy~s1~student'))).data().statusWaktu, undefined);
});

test('approved permit waives an existing fine and a fine classified later; marker needs a real approval', options, async () => {
  const izin = layanan('services/izinService.ts', staff, 'staff');
  await denied(setDoc(doc(staff, 'pembebasanDenda/a~s2~student'), { attendanceId: 'a~s2~student', izinId: 'palsu', createdAt: serverTimestamp() }));
  // Denda sudah ada → dibebaskan bersama keputusan izin.
  await setDoc(doc(admin, 'izin/i1'), { sesiId: 'a~s2', praktikanId: 'student', sesiNama: 'S2', status: 'Menunggu', alasan: 'Sakit perlu istirahat' });
  await izin.periksaIzin('i1', 'Disetujui', { uid: 'staff', nama: 'Staff' });
  assert.equal((await getDoc(doc(admin, 'denda/a~s2~student'))).data().status, 'dibebaskan');
  assert.equal((await getDoc(doc(admin, 'pembebasanDenda/a~s2~student'))).data().izinId, 'i1');
  // Izin disetujui sebelum presensi → tagihan yang dibuat kemudian langsung dibebaskan.
  await setDoc(doc(admin, 'izin/i2'), { sesiId: 'a~s4', praktikanId: 'student', sesiNama: 'S4', status: 'Menunggu', alasan: 'Sakit perlu istirahat' });
  await izin.periksaIzin('i2', 'Disetujui', { uid: 'staff', nama: 'Staff' });
  await hadir('a', 's4', 'student', BATAS + 60000 * 5);
  assert.equal(await layanan('services/dendaService.ts', student, 'student').klasifikasiPresensi('a~s4~student'), 'terlambat');
  assert.equal((await getDoc(doc(admin, 'denda/a~s4~student'))).data().status, 'dibebaskan');
  // Ditolak tidak membebaskan.
  await setDoc(doc(admin, 'izin/i3'), { sesiId: 'a~s3', praktikanId: 'other', sesiNama: 'S3', status: 'Menunggu', alasan: 'Sakit perlu istirahat' });
  await izin.periksaIzin('i3', 'Ditolak', { uid: 'staff', nama: 'Staff' });
  assert.equal((await getDoc(doc(admin, 'denda/a~s3~other'))).data().status, 'belum_dibayar');
});

test('manual payment: student submits, owning Aslab confirms or rejects; no shortcuts for students or other Aslab', options, async () => {
  const id = 'a~s3~other';
  const bayarOther = layanan('services/pembayaranService.ts', other, 'other');
  // Praktikan tidak bisa langsung menandai lunas.
  await denied(updateDoc(doc(other, `denda/${id}`), { status: 'lunas', updatedAt: serverTimestamp() }));
  const order1 = await bayarOther.ajukanPembayaran(id);
  assert.equal((await getDoc(doc(admin, `denda/${id}`))).data().status, 'pending');
  assert.equal((await getDoc(doc(admin, `pembayaran/${order1}`))).data().status, 'pending');
  await assert.rejects(bayarOther.ajukanPembayaran(id), /menunggu konfirmasi/);
  // Aslab Lab lain ditolak; pemilik Lab menolak pengajuan → gagal, lalu bisa diajukan ulang.
  await assert.rejects(layanan('services/pembayaranService.ts', lab2, 'lab2').konfirmasiPembayaran(id, 'lunas'), (e) => e.code === 'permission-denied');
  const aslab = layanan('services/pembayaranService.ts', lab, 'lab');
  await aslab.konfirmasiPembayaran(id, 'tolak');
  assert.equal((await getDoc(doc(admin, `denda/${id}`))).data().status, 'gagal');
  assert.equal((await getDoc(doc(admin, `pembayaran/${order1}`))).data().status, 'failed');
  const order2 = await bayarOther.ajukanPembayaran(id);
  await aslab.konfirmasiPembayaran(id, 'lunas');
  assert.equal((await getDoc(doc(admin, `denda/${id}`))).data().status, 'lunas');
  const sukses = (await getDoc(doc(admin, `pembayaran/${order2}`))).data();
  assert.equal(sukses.status, 'success'); assert.ok(sukses.dibayarPada);
  // Riwayat pembayaran praktikan memuat keduanya; praktikan lain tidak bisa membaca.
  assert.equal((await getDocs(query(collection(other, 'pembayaran'), where('praktikanId', '==', 'other')))).size, 2);
  await denied(getDoc(doc(student, `pembayaran/${order2}`)));
  await assert.rejects(bayarOther.ajukanPembayaran(id), /tidak perlu dibayar/);
  await denied(updateDoc(doc(other, `denda/${id}`), { status: 'pending', updatedAt: serverTimestamp() }));
});

test('owning Aslab can record a cash payment directly; waived or paid invoices cannot be paid again', options, async () => {
  await hadir('a', 's5', 'other', BATAS + 60000);
  assert.equal(await layanan('services/dendaService.ts', other, 'other').klasifikasiPresensi('a~s5~other'), 'terlambat');
  await layanan('services/pembayaranService.ts', lab, 'lab').konfirmasiPembayaran('a~s5~other', 'lunas');
  const denda = (await getDoc(doc(admin, 'denda/a~s5~other'))).data();
  assert.equal(denda.status, 'lunas');
  assert.equal((await getDoc(doc(admin, `pembayaran/${denda.orderIdTerakhir}`))).data().status, 'success');
  await assert.rejects(layanan('services/pembayaranService.ts', student, 'student').ajukanPembayaran('a~s2~student'), /tidak perlu dibayar/);
  // Tagihan palsu yang menunjuk order milik tagihan lain ditolak.
  await denied(setDoc(doc(other, 'pembayaran/a~s5~other~1'), { orderId: 'a~s5~other~1', dendaId: 'a~s5~other', praktikanId: 'other', classId: 'a', sesiNama: denda.sesiNama,
    tanggalTagihan: denda.tanggal, nominal: denda.nominal, status: 'success', statusMidtrans: null, metode: 'manual', redirectUrl: null, kedaluwarsaPada: 0,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), dibayarPada: serverTimestamp() }));
});
