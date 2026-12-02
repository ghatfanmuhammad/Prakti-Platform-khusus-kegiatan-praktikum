const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./helpers/load-typescript.cjs');
const roles = load(path.resolve(path.dirname(module.filename), '../src/features/auth/roles.ts'));
const filename = path.resolve(path.dirname(module.filename), '../src/services/authService.ts');
function setup({ rejected = false, storedRole = 'asprak', verified = true, profileExists = true, authExists = false, wrongPassword = false } = {}) {
  const calls = [];
  const user = { uid: 'stable-uid', email: 'staff@example.test', emailVerified: verified, getIdToken: async () => { calls.push(['refresh']); } };
  const storage = new Map();
  const api = load(filename, {
    './firebase': { auth: { currentUser: user }, db: {} },
    '@react-native-async-storage/async-storage': { setItem: async (k,v) => storage.set(k,v), getItem: async k => storage.get(k), removeItem: async k => storage.delete(k) },
    'firebase/auth': {
      reload: async () => {},
      sendEmailVerification: async () => { calls.push(['verify']); },
      createUserWithEmailAndPassword: async (_auth, email) => {
        if (authExists) throw Object.assign(new Error('exists'), { code: 'auth/email-already-in-use' });
        calls.push(['create', email]); return { user };
      },
      deleteUser: async (account) => { calls.push(['delete', account.uid]); },
      signOut: async () => { calls.push(['signOut']); },
      signInWithEmailAndPassword: async () => {
        if (wrongPassword) throw Object.assign(new Error('bad'), { code: 'auth/invalid-credential' });
        return { user };
      },
    },
    'firebase/firestore': {
      doc: (_db, collection, uid) => ({ collection, uid }), serverTimestamp: () => 'server-time',
      setDoc: async (_ref, data) => { if (rejected) throw Object.assign(new Error('denied'), { code: 'permission-denied' }); calls.push(['save', data]); },
      getDocFromServer: async () => ({ exists: () => profileExists, data: () => ({ uid: user.uid, role: storedRole, name: 'Nama Lama', nimOrCode: '001' }) }),
    },
  });
  return { api, calls, user, storage };
}

test('all three roles map without changing UID; unknown/legacy roles cannot become praktikan', () => {
  const { api } = setup();
  for (const role of ['aslab', 'asprak', 'praktikan']) {
    const user = api.toCurrentUser({ uid: 'same', role, name: 'Nama', nimOrCode: '123' });
    assert.equal(user.role, role); assert.equal(roles.userUid(user), 'same');
  }
  for (const role of ['asisten', 'admin', null]) assert.throws(() => api.toCurrentUser({ role }), /Peran/);
});

test('staff registration stages locally without creating a profile; verification resumes with same UID and requested role', async () => {
  for (const role of ['aslab', 'asprak']) {
    const { api, calls, user } = setup({ verified: false, profileExists: false });
    await assert.rejects(api.registerUser(' Staff@Example.Test ', 'secret', ' Nama ', role, ' 001 '), e => e.code === 'app/email-verification-required');
    assert.deepEqual(calls, [['create', 'staff@example.test'], ['verify']]);
    await assert.rejects(api.completeStaffRegistration(), e => e.code === 'app/email-verification-required');
    assert.equal(calls.some(c => c[0] === 'save'), false);
    user.emailVerified = true;
    const result = await api.completeStaffRegistration();
    assert.equal(result.uid, 'stable-uid'); assert.equal(result.role, role);
    assert.equal(calls.find(c => c[0] === 'save')[1].role, role);
  }
});
test('whitelist rejection after verification retains Auth account and draft for continuation', async () => {
  const { api, calls, storage } = setup({ rejected: true, profileExists: false });
  await assert.rejects(api.registerUser('staff@example.test', 'secret', 'Nama', 'aslab', '001'));
  await assert.rejects(api.completeStaffRegistration(), e => e.code === 'permission-denied');
  assert.equal(calls.some(c => c[0] === 'delete'), false); assert.equal(storage.size, 1);
});
test('Praktikan registration stays immediate and failed profile creation cleans Auth account', async () => {
  const { api, calls } = setup();
  assert.equal((await api.registerUser(' Staff@Example.Test ', 'secret', ' Nama ', 'praktikan', ' 001 ')).role, 'praktikan');
  assert.deepEqual(calls[0], ['create', 'staff@example.test']); assert.equal(calls[1][1].role, 'praktikan');
  const denied = setup({ rejected: true });
  await assert.rejects(denied.api.registerUser('staff@example.test', 'secret', 'Nama', 'praktikan', '001'));
  assert.deepEqual(denied.calls.at(-1), ['delete', 'stable-uid']);
});
test('migrated staff cannot log in until email ownership verified; student remains unaffected', async () => {
  const staff = setup({ verified: false });
  await assert.rejects(staff.api.loginUser('staff@example.test', 'secret'), e => e.code === 'app/email-verification-required');
  assert.equal((await setup({ storedRole: 'praktikan', verified: false }).api.loginUser('student@example.test', 'secret')).role, 'praktikan');
});

test('legacy login requests migration while a migrated account logs in with the same UID', async () => {
  const old = setup({ storedRole: 'asisten' });
  await assert.rejects(old.api.loginUser('old@example.test', 'secret'), (error) => error.code === 'app/role-needs-migration');
  assert.deepEqual(old.calls, [['signOut']]);
  const current = await setup().api.loginUser('old@example.test', 'secret');
  assert.equal(current.role, 'asprak'); assert.equal(current.uid, 'stable-uid');
});

test('unfinished Auth account resumes registration with the same email and password', async () => {
  // Praktikan: profil dibuat untuk UID lama, akun tidak dihapus.
  const student = setup({ authExists: true, profileExists: false });
  assert.equal((await student.api.registerUser('staff@example.test', 'secret', 'Nama', 'praktikan', '001')).uid, 'stable-uid');
  assert.deepEqual(student.calls.map(c => c[0]), ['save']);
  // Staf terverifikasi: langsung melanjutkan ke pembuatan profil (rules tetap memeriksa daftar putih).
  const staff = setup({ authExists: true, profileExists: false });
  assert.equal((await staff.api.registerUser('staff@example.test', 'secret', 'Nama', 'asprak', '001')).role, 'asprak');
  // Staf belum terverifikasi: email verifikasi dikirim ulang.
  const unverified = setup({ authExists: true, profileExists: false, verified: false });
  await assert.rejects(unverified.api.registerUser('staff@example.test', 'secret', 'Nama', 'asprak', '001'), e => e.code === 'app/email-verification-required');
  assert.ok(unverified.calls.some(c => c[0] === 'verify'));
  // Profil ditolak pada akun lama: hanya keluar, tidak menghapus akun.
  const denied = setup({ authExists: true, profileExists: false, rejected: true });
  await assert.rejects(denied.api.registerUser('staff@example.test', 'secret', 'Nama', 'praktikan', '001'));
  assert.equal(denied.calls.some(c => c[0] === 'delete'), false);
  assert.deepEqual(denied.calls.at(-1), ['signOut']);
});

test('existing account with another password or a complete profile is not taken over', async () => {
  const other = setup({ authExists: true, wrongPassword: true });
  await assert.rejects(other.api.registerUser('staff@example.test', 'x', 'Nama', 'praktikan', '001'), e => e.code === 'auth/email-already-in-use');
  const complete = setup({ authExists: true, profileExists: true });
  await assert.rejects(complete.api.registerUser('staff@example.test', 'secret', 'Nama', 'praktikan', '001'), e => e.code === 'app/account-exists');
  assert.equal(complete.calls.some(c => c[0] === 'save'), false);
});

test('login without profile or local draft signs out and points to registration', async () => {
  const { api, calls } = setup({ profileExists: false, verified: false });
  await assert.rejects(api.loginUser('staff@example.test', 'secret'), e => e.code === 'app/profile-not-found');
  assert.deepEqual(calls.at(-1), ['signOut']);
});

test('whitelist denial carries the requested staff role for the error message', async () => {
  const { api, storage } = setup({ rejected: true, profileExists: false });
  storage.set('prakti:registrasi-staf:stable-uid', JSON.stringify({ name: 'Nama', role: 'asprak', nimOrCode: '001' }));
  await assert.rejects(api.completeStaffRegistration(), e => e.code === 'permission-denied' && e.role === 'asprak');
  assert.match(api.formatAuthError('permission-denied', { role: 'asprak' }), /Impor Asprak/);
});

test('route role matrix rejects cross-role operational screens', () => {
  assert.equal(roles.canOpenRoute('aslab', 'data'), true);
  assert.equal(roles.canOpenRoute('aslab', 'izin'), false);
  assert.equal(roles.canOpenRoute('asprak', 'izin'), true);
  assert.equal(roles.canOpenRoute('asprak', 'presensi'), false);
  assert.equal(roles.canOpenRoute('praktikan', 'presensi'), true);
  assert.equal(roles.canOpenRoute('praktikan', 'rekap'), false);
  for (const role of ['aslab', 'asprak', 'praktikan']) assert.equal(roles.canOpenRoute(role, 'unknown'), false);
});
