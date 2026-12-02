import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';

// Regresi SRS-023: Aslab menugaskan Asprak lewat transaksi yang sama dengan `tambahAsprak`
// (membaca dokumen pengampu yang BELUM ada sebelum menulisnya).
const address = process.env.FIRESTORE_EMULATOR_HOST;
const options = { skip: !address && 'Local Firestore emulator required' };
const projectId = 'demo-prakti-srs023-tugaskan';
const apps = [];
const denied = (op) => assert.rejects(op, (error) => error.code === 'permission-denied');
let admin, aslab, otherLab;

function client(uid) {
  const app = initializeApp({ projectId, apiKey: 'demo-key', appId: 'demo-app' }, `srs023-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  const url = new URL(`http://${address}`);
  connectFirestoreEmulator(db, url.hostname, Number(url.port), {
    mockUserToken: uid === 'owner' ? 'owner' : { sub: uid, email: `${uid}@example.test`, email_verified: true },
  });
  return db;
}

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

  admin = client('owner');
  const batch = writeBatch(admin);
  for (const [uid, role] of [['lab', 'aslab'], ['lab2', 'aslab'], ['asp', 'asprak']]) {
    batch.set(doc(admin, 'staf_terdaftar', `${uid}@example.test`), { email: `${uid}@example.test`, role });
    batch.set(doc(admin, 'users', uid), { uid, role, email: `${uid}@example.test`, name: uid, nimOrCode: 'K-' + uid });
  }
  batch.set(doc(admin, 'users/mhs'), { uid: 'mhs', role: 'praktikan', email: 'mhs@example.test', name: 'mhs', nimOrCode: '1' });
  batch.set(doc(admin, 'classes/a'), { aslabUid: 'lab', kode: 'A', namaPraktikum: 'Lab A', participantCount: 0, scheduleCount: 0, sessionCount: 0, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
  await batch.commit();
  aslab = client('lab');
  otherLab = client('lab2');
});
after(async () => { await Promise.all(apps.map(deleteApp)); });

function tugaskan(db, classId, uid) {
  const ref = doc(db, 'pengampu', `${classId}~${uid}`);
  return runTransaction(db, async (tx) => {
    const [existing] = await Promise.all([
      tx.get(ref),
      tx.get(doc(db, 'classes', classId)),
      tx.get(doc(db, 'users', uid)),
    ]);
    if (existing.exists()) throw new Error('sudah ada');
    tx.set(ref, { classId, uid, nama: 'Asprak', kode: 'K-' + uid, email: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  });
}

test('Aslab pemilik Lab bisa membaca pengampu yang belum ada lalu menugaskan Asprak', options, async () => {
  assert.equal((await getDoc(doc(aslab, 'pengampu/a~asp'))).exists(), false);
  await tugaskan(aslab, 'a', 'asp');
  assert.equal((await getDoc(doc(aslab, 'pengampu/a~asp'))).data().classId, 'a');
});

test('Aslab pemilik Lab bisa memeriksa peserta yang belum ada; Aslab lain tidak', options, async () => {
  assert.equal((await getDoc(doc(aslab, 'participants/a~mhs'))).exists(), false);
  await denied(getDoc(doc(otherLab, 'participants/a~mhs')));
});

test('Aslab lain dan akun non-Asprak tetap ditolak', options, async () => {
  await denied(getDoc(doc(otherLab, 'pengampu/a~mhs')));
  await denied(tugaskan(otherLab, 'a', 'mhs'));
  await denied(tugaskan(aslab, 'a', 'mhs'));
});
