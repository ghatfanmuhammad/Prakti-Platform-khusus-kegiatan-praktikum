import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore, writeBatch, doc } from 'firebase/firestore';
export const address = process.env.FIRESTORE_EMULATOR_HOST;
export const emulatorOnly = { skip: !address && 'Local Firestore emulator required' };
export const denied = op => assert.rejects(op, e => e.code === 'permission-denied');
export function fixture(projectId) {
  const apps = [];
  const client = (uid, verified = true) => {
    const app = initializeApp({ projectId, apiKey: 'demo', appId: 'demo' }, `${projectId}-${apps.length}`); apps.push(app);
    const db = getFirestore(app), url = new URL(`http://${address}`);
    connectFirestoreEmulator(db, url.hostname, Number(url.port), { mockUserToken: uid === 'owner' ? 'owner' : { sub: uid, email: `${uid}@example.test`, email_verified: verified } });
    return db;
  };
  return { client, close: () => Promise.all(apps.map(deleteApp)), async start() {
    assert.match(address, /^(127\.0\.0\.1|localhost):\d+$/);
    const content = await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8');
    const response = await fetch(`http://${address}/emulator/v1/projects/${projectId}:securityRules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }) });
    assert.equal(response.ok, true, await response.text());
    assert.equal((await fetch(`http://${address}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: 'DELETE' })).ok, true);
    return client('owner');
  }, async users(admin, roles) {
    const batch = writeBatch(admin);
    for (const [uid, role] of Object.entries(roles)) {
      batch.set(doc(admin, 'users', uid), { uid, role, email: `${uid}@example.test` });
      if (role !== 'praktikan') batch.set(doc(admin, 'staf_terdaftar', `${uid}@example.test`), { role });
    }
    await batch.commit();
  } };
}
