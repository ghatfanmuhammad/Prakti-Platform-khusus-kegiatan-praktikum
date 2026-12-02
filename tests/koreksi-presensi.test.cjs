// Koreksi kehadiran oleh Asprak: prioritas tampilan rekap dan validasi input.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./helpers/load-typescript.cjs');

const { barisRekap, STATUS_HADIR } = load(path.resolve(__dirname, '../src/features/asisten/rekap.ts'));
const { validasiKoreksi, koreksiId } = load(path.resolve(__dirname, '../src/features/presensi/koreksi.ts'), {
  'firebase/firestore': {},
  '../../services/firebase': { auth: {}, db: {} },
});

const people = ['ontime', 'late', 'absent', 'permit'].map((id) => ({ id, nama: id, nim: id }));
const present = [
  { praktikanId: 'ontime', sesiId: 'a~s', statusWaktu: 'tepat_waktu' },
  { praktikanId: 'late', sesiId: 'a~s', statusWaktu: 'terlambat', menitTerlambat: 5 },
];
const approved = [{ praktikanId: 'permit', sesiId: 'a~s', status: 'Disetujui' }];
const koreksi = (praktikanId, status, sesiId = 'a~s') => ({
  id: `${sesiId}~${praktikanId}`, classId: 'a', sesiId, praktikanId, status, alasan: 'GPS bermasalah', olehUid: 'asp',
});

test('tanpa koreksi, rekap tetap seperti sebelumnya', () => {
  assert.deepEqual(barisRekap('a~s', people, present, approved).map((r) => r.status), ['tepat_waktu', 'terlambat', 'belum', 'izin']);
  assert.ok(barisRekap('a~s', people, present, approved).every((r) => r.koreksi === null));
});

test('koreksi menggantikan status presensi asli tanpa mengubah datanya; izin tetap diutamakan', () => {
  const before = JSON.stringify(present);
  const rows = barisRekap('a~s', people, present, approved, [
    koreksi('absent', 'hadir'),
    koreksi('late', 'tidak_hadir'),
    koreksi('permit', 'tidak_hadir'),
  ]);
  assert.deepEqual(rows.map((r) => r.status), ['tepat_waktu', 'tidak_hadir_koreksi', 'hadir_koreksi', 'izin']);
  assert.equal(rows[2].koreksi.alasan, 'GPS bermasalah');
  assert.equal(rows[3].koreksi, null, 'izin yang disetujui tidak ditimpa koreksi');
  // Waktu presensi asli tetap terlihat walau dikoreksi tidak hadir.
  assert.equal(rows[1].menitTerlambat, 5);
  assert.equal(JSON.stringify(present), before);
  // Koreksi sesi lain diabaikan.
  assert.equal(barisRekap('a~s', people, present, [], [koreksi('absent', 'hadir', 'b~s')])[2].status, 'belum');
  // Ringkasan "hadir" menghitung koreksi hadir, bukan koreksi tidak hadir.
  assert.equal(rows.filter((r) => STATUS_HADIR.includes(r.status)).length, 2);
});

test('validasi koreksi mewajibkan status dan alasan 3–200 karakter', () => {
  assert.equal(validasiKoreksi('hadir', 'GPS rusak'), null);
  assert.equal(validasiKoreksi('tidak_hadir', 'Meninggalkan lab'), null);
  assert.match(validasiKoreksi('izin', 'apa saja'), /Pilih status/);
  assert.match(validasiKoreksi('hadir', '  a '), /wajib diisi/);
  assert.match(validasiKoreksi('hadir', 'x'.repeat(201)), /maksimal 200/);
  assert.equal(koreksiId('kelas~sesi', 'uid'), 'kelas~sesi~uid');
});
