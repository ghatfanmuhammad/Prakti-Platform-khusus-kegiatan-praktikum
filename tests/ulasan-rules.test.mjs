import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';

// Ulasan praktikum (ulasanPraktikum): ditulis praktikan yang hadir pada sesi yang sudah ditutup.
const address = process.env.FIRESTORE_EMULATOR_HOST;
const options = { skip: !address && 'Local Firestore emulator required' };
const projectId = 'demo-prakti-ulasan';
const apps = [];
const denied = (op) => assert.rejects(op, (error) => error.code === 'permission-denied');
const db = {};

function client(uid) {
  const app = initializeApp({ projectId, apiKey: 'demo-key', appId: 'demo-app' }, `ulasan-${apps.length}`);
  apps.push(app);
  const firestore = getFirestore(app);
  const url = new URL(`http://${address}`);
  connectFirestoreEmulator(firestore, url.hostname, Number(url.port), {
    mockUserToken: uid === 'owner' ? 'owner' : { sub: uid, email: `${uid}@example.test`, email_verified: true },
  });
  return firestore;
}

const now = () => Timestamp.now();

before(async () => {
  if (!address) return;
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  const applied = await fetch(`http://${address}/emulator/v1/projects/${projectId}:securityRules`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: rules }] } }),
  });
  assert.equal(applied.ok, true, await applied.text());
  await fetch(`http://${address}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: 'DELETE' });

  const admin = client('owner');
  const batch = writeBatch(admin);
  const peran = { lab: 'aslab', asp: 'asprak', asp2: 'asprak', hadir: 'praktikan', koreksiHadir: 'praktikan', koreksiAbsen: 'praktikan', absen: 'praktikan', luar: 'praktikan' };
  for (const [uid, role] of Object.entries(peran)) {
    if (role !== 'praktikan') batch.set(doc(admin, 'staf_terdaftar', `${uid}@example.test`), { email: `${uid}@example.test`, role });
    batch.set(doc(admin, 'users', uid), { uid, role, email: `${uid}@example.test`, name: uid, nimOrCode: 'K-' + uid });
  }
  batch.set(doc(admin, 'classes/a'), { aslabUid: 'lab', kode: 'A', namaLab: 'Lab A', namaPraktikum: 'PPK', participantCount: 4, scheduleCount: 1, sessionCount: 2, createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'classes/b'), { aslabUid: 'lab', kode: 'B', namaLab: 'Lab B', namaPraktikum: 'PPK', participantCount: 1, scheduleCount: 1, sessionCount: 1, createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'classes/a/sessions/tutup'), { scheduleId: 'j', tanggal: '2026-11-24', status: 'ditutup', createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'classes/a/sessions/buka'), { scheduleId: 'j', tanggal: '2026-12-01', status: 'dibuka', createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'pengampu/a~asp'), { classId: 'a', uid: 'asp', nama: 'asp', kode: 'K-asp', createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'pengampu/b~asp2'), { classId: 'b', uid: 'asp2', nama: 'asp2', kode: 'K-asp2', createdAt: now(), updatedAt: now() });
  for (const uid of ['hadir', 'koreksiHadir', 'koreksiAbsen', 'absen']) {
    batch.set(doc(admin, `participants/a~${uid}`), { classId: 'a', uid, nama: uid, nim: '1' });
  }
  batch.set(doc(admin, 'participants/b~luar'), { classId: 'b', uid: 'luar', nama: 'luar', nim: '2' });
  for (const [sesi, uid] of [['tutup', 'hadir'], ['buka', 'hadir'], ['tutup', 'koreksiAbsen']]) {
    batch.set(doc(admin, `attendance/a~${sesi}~${uid}`), { classId: 'a', sessionId: sesi, sesiId: `a~${sesi}`, praktikanId: uid, kode: '123456', waktuHadir: now() });
  }
  batch.set(doc(admin, 'koreksiPresensi/a~tutup~koreksiHadir'), { classId: 'a', sesiId: 'a~tutup', praktikanId: 'koreksiHadir', status: 'hadir', alasan: 'GPS rusak', olehUid: 'asp', updatedAt: now() });
  batch.set(doc(admin, 'koreksiPresensi/a~tutup~koreksiAbsen'), { classId: 'a', sesiId: 'a~tutup', praktikanId: 'koreksiAbsen', status: 'tidak_hadir', alasan: 'Keluar lab', olehUid: 'asp', updatedAt: now() });
  await batch.commit();

  for (const uid of Object.keys(peran)) db[uid] = client(uid);
});
after(async () => { await Promise.all(apps.map(deleteApp)); });

const isi = (uid, overrides = {}) => ({
  classId: 'a',
  sesiId: 'a~tutup',
  praktikanId: uid,
  komentar: 'Asisten menjelaskan dengan jelas',
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...overrides,
});

// Sama dengan simpanUlasan di aplikasi: baca dokumen (mungkin belum ada) lalu set/update.
function simpan(firestore, uid, komentar, sesiId = 'a~tutup') {
  const ref = doc(firestore, 'ulasanPraktikum', `${sesiId}~${uid}`);
  return runTransaction(firestore, async (tx) => {
    const lama = await tx.get(ref);
    const data = { classId: 'a', sesiId, praktikanId: uid, komentar, updatedAt: serverTimestamp() };
    if (lama.exists()) tx.update(ref, data);
    else tx.set(ref, { ...data, createdAt: serverTimestamp() });
  });
}

test('praktikan yang hadir (atau dikoreksi hadir) bisa menulis dan mengubah ulasan sesi yang ditutup', options, async () => {
  await simpan(db.hadir, 'hadir', 'Asisten menjelaskan dengan jelas');
  await simpan(db.hadir, 'hadir', 'Modul kurang lengkap tapi asisten sabar');
  assert.equal((await getDoc(doc(db.hadir, 'ulasanPraktikum/a~tutup~hadir'))).data().komentar, 'Modul kurang lengkap tapi asisten sabar');
  await simpan(db.koreksiHadir, 'koreksiHadir', 'Penjelasan mudah dipahami');
});

test('sesi belum ditutup, tidak hadir, dikoreksi tidak hadir, dan bukan peserta ditolak', options, async () => {
  await denied(simpan(db.hadir, 'hadir', 'Masih berlangsung', 'a~buka'));
  await denied(simpan(db.absen, 'absen', 'Tidak datang tapi menilai'));
  await denied(simpan(db.koreksiAbsen, 'koreksiAbsen', 'Saya keluar lebih awal'));
  await denied(setDoc(doc(db.luar, 'ulasanPraktikum/a~tutup~luar'), isi('luar')));
});

test('isi tidak valid, menulis atas nama orang lain, dan staf menulis ditolak', options, async () => {
  await denied(setDoc(doc(db.koreksiHadir, 'ulasanPraktikum/a~tutup~koreksiHadir'), isi('koreksiHadir', { komentar: ' ok ' })));
  await denied(setDoc(doc(db.koreksiHadir, 'ulasanPraktikum/a~tutup~koreksiHadir'), isi('koreksiHadir', { komentar: 'x'.repeat(501) })));
  await denied(setDoc(doc(db.koreksiHadir, 'ulasanPraktikum/a~tutup~koreksiHadir'), isi('koreksiHadir', { sentimen: 'positif' })));
  await denied(setDoc(doc(db.absen, 'ulasanPraktikum/a~tutup~hadir'), isi('hadir')));
  await denied(updateDoc(doc(db.absen, 'ulasanPraktikum/a~tutup~hadir'), { komentar: 'Diubah orang lain' }));
  await denied(setDoc(doc(db.asp, 'ulasanPraktikum/a~tutup~asp'), isi('asp')));
  await denied(deleteDoc(doc(db.hadir, 'ulasanPraktikum/a~tutup~hadir')));
});

test('staf Lab membaca ulasan sesinya; praktikan hanya ulasan miliknya', options, async () => {
  const sesiQuery = (firestore) => query(collection(firestore, 'ulasanPraktikum'), where('classId', '==', 'a'), where('sesiId', '==', 'a~tutup'));
  assert.equal((await getDocs(sesiQuery(db.asp))).size, 2);
  assert.equal((await getDocs(sesiQuery(db.lab))).size, 2);
  await denied(getDocs(sesiQuery(db.asp2)));
  await denied(getDocs(sesiQuery(db.hadir)));

  assert.equal((await getDocs(query(collection(db.hadir, 'ulasanPraktikum'), where('praktikanId', '==', 'hadir')))).size, 1);
  await denied(getDoc(doc(db.koreksiHadir, 'ulasanPraktikum/a~tutup~hadir')));
  await denied(getDocs(query(collection(db.koreksiHadir, 'ulasanPraktikum'), where('praktikanId', '==', 'hadir'))));
});
