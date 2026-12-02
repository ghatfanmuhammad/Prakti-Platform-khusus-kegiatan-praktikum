// Model sentimen ulasan praktikum (EDOM, berjalan di perangkat) dan validasi ulasan.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./helpers/load-typescript.cjs');

const model = require('../src/features/ulasan/model-edom.json');
const sentimen = load(path.resolve(__dirname, '../src/features/ulasan/sentimen.ts'), {
  './model-edom.json': model,
});
const { validasiKomentar, ulasanId } = load(path.resolve(__dirname, '../src/features/ulasan/ulasan.ts'), {
  'firebase/firestore': {},
  '../../services/firebase': { auth: {}, db: {} },
});

test('model bawaan memprediksi komentar jelas dengan label yang masuk akal', () => {
  assert.equal(sentimen.prediksiSentimen('Asisten menjelaskan langkah praktikum dengan jelas.').label, 'positif');
  assert.equal(sentimen.prediksiSentimen('Sangat membantu, terima kasih kak!').label, 'positif');
  assert.equal(sentimen.prediksiSentimen('penjelasannya terlalu cepat dan tidak jelas').label, 'negatif');
  // Alias "gak" → "tidak" ikut dipakai.
  assert.equal(sentimen.prediksiSentimen('gak paham materinya').label, 'negatif');
});

test('komentar kosong atau tanpa kosakata dikenal tidak dianggap netral', () => {
  assert.deepEqual(sentimen.prediksiSentimen(''), { label: null, status: 'empty_input', scores: null });
  assert.deepEqual(sentimen.prediksiSentimen('xyz qwe'), { label: null, status: 'unknown_vocabulary', scores: null });
  // HTML dibuang dan aksen dinormalkan sebelum dicocokkan.
  assert.equal(sentimen.prediksiSentimen('<b>Sangat</b> membantu').label, sentimen.prediksiSentimen('Sangat membantu').label);
});

test('skor deterministik dan memakai tiga kelas model', () => {
  const a = sentimen.prediksiSentimen('modul praktikum kurang lengkap tapi asisten sabar');
  const b = sentimen.prediksiSentimen('modul praktikum kurang lengkap tapi asisten sabar');
  assert.equal(a.scores.length, 3);
  assert.deepEqual(a, b);
  assert.equal(a.label, model.labels[a.scores.indexOf(Math.max(...a.scores))]);
});

test('model dengan format atau label tak dikenal ditolak', () => {
  assert.throws(() => sentimen.buatKlasifikasiSentimen({ ...model, schema_version: 2 }), /tidak didukung/);
  assert.throws(() => sentimen.buatKlasifikasiSentimen({ ...model, preprocessing: 'lain' }), /tidak didukung/);
  assert.throws(() => sentimen.buatKlasifikasiSentimen({ ...model, labels: ['baik', 'netral', 'buruk'] }), /Label/);
});

test('ringkasan menghitung tiap kategori termasuk yang tidak terbaca', () => {
  const r = sentimen.ringkasSentimen([
    'Asisten menjelaskan dengan jelas',
    'penjelasannya terlalu cepat dan tidak jelas',
    'xyz',
  ]);
  assert.equal(r.total, 3);
  assert.equal(r.positif + r.netral + r.negatif + r.tidak_terbaca, 3);
  assert.equal(r.tidak_terbaca, 1);
});

test('validasi ulasan 5–500 karakter dan format ID', () => {
  assert.equal(validasiKomentar('Modul jelas'), null);
  assert.match(validasiKomentar('  ok '), /minimal 5/);
  assert.match(validasiKomentar('x'.repeat(501)), /maksimal 500/);
  assert.equal(ulasanId('kelas~sesi', 'uid'), 'kelas~sesi~uid');
});
