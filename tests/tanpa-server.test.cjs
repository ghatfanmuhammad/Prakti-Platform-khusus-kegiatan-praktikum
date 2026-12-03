// Modul murni untuk mode tanpa Cloud Functions: kebijakan denda, deteksi notifikasi lokal, ringkasan staf.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./helpers/load-typescript.cjs');

const klien = load(path.resolve(__dirname, '../src/features/pembayaran/kebijakanDenda.ts'));
const server = load(path.resolve(__dirname, '../functions/src/denda-policy.ts'));
const pemantau = load(path.resolve(__dirname, '../src/features/notifikasi/pemantau.ts'));
const pesan = load(path.resolve(__dirname, '../src/features/notifikasi/pesan.ts'));

test('kebijakan denda aplikasi identik dengan versi server untuk batas, pembulatan, dan validasi', () => {
  const mulai = klien.mulaiSesiMs('2026-11-30', '08:00');
  assert.equal(mulai, server.mulaiSesiMs('2026-11-30', '08:00'));
  assert.equal(mulai, Date.parse('2026-11-30T01:00:00Z'));
  for (const offset of [-60000, 0, 1, 59999, 60000, 60001, 150500, 3600000]) {
    for (const tol of [0, 5, 120]) {
      const hadir = mulai + tol * 60000 + offset;
      assert.deepEqual(klien.hitungKeterlambatan(hadir, mulai, tol), server.hitungKeterlambatan(hadir, mulai, tol));
    }
  }
  assert.deepEqual(klien.hitungKeterlambatan(mulai + 150500, mulai, 0), { statusWaktu: 'terlambat', menitTerlambat: 3 });
  for (const [t, j] of [['2026-02-30', '08:00'], ['2026-11-30', '24:00'], ['30-11-2026', '08:00']]) {
    assert.throws(() => klien.mulaiSesiMs(t, j)); assert.throws(() => server.mulaiSesiMs(t, j));
  }
  assert.throws(() => klien.hitungKeterlambatan(mulai, mulai, 121));
  assert.deepEqual(klien.pecahAttendanceId('a~s~u'), server.pecahAttendanceId('a~s~u'));
  assert.equal(klien.toleransiLab(undefined), 0);
  assert.equal(klien.nominalDendaValid(5000), true);
  for (const n of [0, -1, 1.5, '5000', undefined]) assert.equal(klien.nominalDendaValid(n), false);
  assert.equal(klien.buatOrderId('a~s~u', 1700000000000.7), 'a~s~u~1700000000000');
});

const kelas = { id: 'a', namaPraktikum: 'Basis Data', kode: 'A' };
function data(o = {}) {
  return {
    jadwal: { 'a~j': { hari: 'Senin', mulai: '08:00', selesai: '10:00', ruangan: 'Lab 1', kelas } },
    sesi: { 'a~s': { status: 'belum_dibuka', tanggal: '2026-11-30', scheduleId: 'j', modul: 'M1', topik: null, kelas } },
    izin: { i: { status: 'Menunggu', sesiNama: 'Basis Data M1' } },
    denda: {},
    pembayaran: {},
    ...o,
  };
}

test('keadaan pertama hanya menjadi acuan; tanpa perubahan tidak ada notifikasi', () => {
  assert.deepEqual(pemantau.deteksiPerubahan(null, data()), []);
  const acuan = pemantau.ringkasKeadaan(data());
  assert.deepEqual(pemantau.deteksiPerubahan(acuan, data()), []);
  // Ringkasan bisa disimpan sebagai JSON dan dibaca ulang tanpa berubah makna.
  assert.deepEqual(pemantau.deteksiPerubahan(JSON.parse(JSON.stringify(acuan)), data()), []);
});

test('transisi sesi dibuka, jadwal berubah, sesi dipindah, dan keputusan izin menghasilkan notifikasi yang benar', () => {
  const acuan = pemantau.ringkasKeadaan(data());
  const dibuka = data({ sesi: { 'a~s': { ...data().sesi['a~s'], status: 'dibuka' } } });
  assert.deepEqual(pemantau.deteksiPerubahan(acuan, dibuka).map((n) => n.data), [{ jenis: 'sesi_dibuka', sesiId: 'a~s' }]);
  // Sesi yang sudah dibuka tidak diberitahukan lagi.
  assert.deepEqual(pemantau.deteksiPerubahan(pemantau.ringkasKeadaan(dibuka), dibuka), []);
  const pindahRuang = data({ jadwal: { 'a~j': { ...data().jadwal['a~j'], ruangan: 'Lab 2' } } });
  assert.deepEqual(pemantau.deteksiPerubahan(acuan, pindahRuang).map((n) => n.title), ['Jadwal praktikum berubah']);
  const pindahTanggal = data({ sesi: { 'a~s': { ...data().sesi['a~s'], tanggal: '2026-12-07' } } });
  assert.deepEqual(pemantau.deteksiPerubahan(acuan, pindahTanggal).map((n) => n.title), ['Jadwal sesi berubah']);
  const diputuskan = data({ izin: { i: { status: 'Ditolak', sesiNama: 'Basis Data M1', reviewedBy: 'Asprak' } } });
  const [izin] = pemantau.deteksiPerubahan(acuan, diputuskan);
  assert.equal(izin.title, 'Izin ditolak'); assert.match(izin.body, /Asprak/);
});

test('tagihan baru dan hasil konfirmasi pembayaran diberitahukan; tagihan dibebaskan dan pengajuan sendiri tidak', () => {
  const acuan = pemantau.ringkasKeadaan(data());
  const tagihan = { status: 'belum_dibayar', sesiNama: 'Basis Data M1', menitTerlambat: 3, nominal: 5000 };
  assert.deepEqual(pemantau.deteksiPerubahan(acuan, data({ denda: { d: tagihan } })).map((n) => n.data), [{ jenis: 'denda_baru', dendaId: 'd' }]);
  assert.deepEqual(pemantau.deteksiPerubahan(acuan, data({ denda: { d: { ...tagihan, status: 'dibebaskan' } } })), []);
  const ajukan = data({ denda: { d: { ...tagihan, status: 'pending' } }, pembayaran: { o: { status: 'pending', sesiNama: 'Basis Data M1', nominal: 5000 } } });
  const setelahAjukan = pemantau.ringkasKeadaan(ajukan);
  assert.deepEqual(pemantau.deteksiPerubahan({ ...setelahAjukan, pembayaran: {} }, ajukan).filter((n) => n.data.jenis.startsWith('pembayaran')), []);
  const lunas = data({ pembayaran: { o: { status: 'success', sesiNama: 'Basis Data M1', nominal: 5000 } } });
  assert.deepEqual(pemantau.deteksiPerubahan(setelahAjukan, lunas).map((n) => n.data.jenis), ['pembayaran_berhasil']);
  const ditolak = data({ pembayaran: { o: { status: 'failed', sesiNama: 'Basis Data M1', nominal: 5000 } } });
  assert.deepEqual(pemantau.deteksiPerubahan(setelahAjukan, ditolak).map((n) => n.data.jenis), ['pembayaran_gagal']);
});

test('kategori yang belum pernah dimuat dijadikan acuan, bukan dianggap baru', () => {
  const tanpaDenda = { ...pemantau.ringkasKeadaan(data()), denda: undefined };
  const tagihan = { status: 'belum_dibayar', sesiNama: 'X', menitTerlambat: 1, nominal: 5000 };
  assert.deepEqual(pemantau.deteksiPerubahan(tanpaDenda, data({ denda: { d: tagihan } })), []);
});

test('ringkasan untuk staf menjelaskan notifikasi lokal', () => {
  assert.match(pesan.ringkasHasil({ penerima: 0, terkirim: 0, tanpaToken: 0, gagal: 0, lokal: true }), /^Praktikan mendapat notifikasi di aplikasi PRAKTI/);
});

test('notifikasi lokal untuk Asprak mendeteksi izin baru, presensi masuk, dan perubahan jadwal', () => {
  const awal = data({ presensi: {} });
  const acuan = pemantau.ringkasKeadaan(awal);
  assert.deepEqual(pemantau.deteksiPerubahanStaf('asprak', null, awal), []);
  const baru = data({
    izin: {
      ...awal.izin,
      i2: { status: 'Menunggu', sesiNama: 'Basis Data M1', praktikanNama: 'Bayu' },
    },
    presensi: {
      'a~s~u1': { sesiId: 'a~s', praktikanNama: 'Bayu', sesiNama: 'Basis Data · Kelas A', statusWaktu: 'terlambat', menitTerlambat: 4 },
    },
    jadwal: { 'a~j': { ...awal.jadwal['a~j'], ruangan: 'Lab 3' } },
  });
  const notif = pemantau.deteksiPerubahanStaf('asprak', acuan, baru);
  assert.deepEqual(notif.map((n) => n.data), [
    { jenis: 'izin_baru', izinId: 'i2' },
    { jenis: 'jadwal_berubah', classId: 'a' },
    { jenis: 'presensi_masuk', sesiId: 'a~s' },
  ]);
  assert.equal(notif[2].title, 'Presensi terlambat');
});

test('notifikasi lokal untuk Aslab mendeteksi konfirmasi pembayaran denda, tagihan baru, izin baru, dan sesi dibuka', () => {
  const awal = data();
  const acuan = pemantau.ringkasKeadaan(awal);
  const tagihan = { status: 'belum_dibayar', sesiNama: 'Basis Data M1', praktikanNama: 'Bayu', menitTerlambat: 5, nominal: 5000 };
  const denganTagihan = data({ denda: { d1: tagihan } });
  const notifBaru = pemantau.deteksiPerubahanStaf('aslab', acuan, denganTagihan);
  assert.deepEqual(notifBaru.map((n) => n.data), [{ jenis: 'denda_staf', dendaId: 'd1' }]);

  const acuanTagihan = pemantau.ringkasKeadaan(denganTagihan);
  const ajukanBayar = data({
    denda: { d1: { ...tagihan, status: 'pending' } },
    sesi: { 'a~s': { ...awal.sesi['a~s'], status: 'dibuka' } },
  });
  const notifPending = pemantau.deteksiPerubahanStaf('aslab', acuanTagihan, ajukanBayar);
  assert.deepEqual(notifPending.map((n) => n.data), [
    { jenis: 'konfirmasi_pembayaran', dendaId: 'd1' },
    { jenis: 'sesi_dibuka_staf', sesiId: 'a~s' },
  ]);
  assert.equal(notifPending[0].title, 'Konfirmasi pembayaran denda');
});
