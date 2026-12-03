const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./helpers/load-typescript.cjs');
const registration = path.resolve(__dirname, '../src/features/notifikasi/registrasiPush.ts');

function perangkat(permission, { os = 'android', request = permission, storeClient = false } = {}) {
  const calls = [];
  const { daftarkanPerangkat } = load(registration, {
    'react-native': { Platform: { OS: os } },
    'expo-constants': { __esModule: true, default: {
      expoConfig: { extra: { eas: { projectId: 'test-project' } } },
      executionEnvironment: storeClient ? 'storeClient' : 'standalone',
    }, ExecutionEnvironment: { StoreClient: 'storeClient' } },
    'expo-notifications': {
      AndroidImportance: { HIGH: 4 }, IosAuthorizationStatus: { PROVISIONAL: 3 },
      setNotificationChannelAsync: async () => { calls.push('channel'); },
      getPermissionsAsync: async () => { calls.push('permission'); return permission; },
      requestPermissionsAsync: async () => { calls.push('prompt'); return request; },
      getExpoPushTokenAsync: async () => { calls.push('token'); return { data: 'ExpoPushToken[device]' }; },
    },
  });
  return { daftarkanPerangkat, calls };
}

test('denied notification permission returns nonfatal status and never obtains a token', async () => {
  for (const canAskAgain of [true, false]) {
    const device = perangkat({ granted: false, canAskAgain });
    assert.deepEqual(await device.daftarkanPerangkat(), { kind: 'izin_ditolak', bisaDimintaLagi: canAskAgain });
    assert.deepEqual(device.calls, ['channel', 'permission', ...(canAskAgain ? ['prompt'] : [])]);
  }
});

test('resume checks permissions without prompting; Android channel precedes the permission check; no push token is requested', async () => {
  const denied = perangkat({ granted: false, canAskAgain: true });
  await denied.daftarkanPerangkat(false);
  assert.deepEqual(denied.calls, ['channel', 'permission']);
  const granted = perangkat({ granted: true });
  assert.deepEqual(await granted.daftarkanPerangkat(), { kind: 'aktif' });
  assert.deepEqual(granted.calls, ['channel', 'permission']);
});

test('web is unsupported; Android Expo Go supports local notifications; iOS provisional permission works', async () => {
  const web = perangkat({}, { os: 'web' });
  assert.equal((await web.daftarkanPerangkat()).kind, 'tidak_didukung');
  assert.deepEqual(web.calls, []);
  const expoGo = perangkat({ granted: true }, { storeClient: true });
  assert.deepEqual(await expoGo.daftarkanPerangkat(), { kind: 'aktif' });
  const device = perangkat({ granted: false, canAskAgain: false, ios: { status: 3 } }, { os: 'ios' });
  assert.equal((await device.daftarkanPerangkat()).kind, 'aktif');
});

test('sync removes a legacy token stored by this device only; inactive request saves nothing', async () => {
  const storage = new Map([['@prakti/push/student', 'ExpoPushToken[this-device]']]);
  const deletes = [];
  let status = { kind: 'aktif' };
  const adapters = {
    '@react-native-async-storage/async-storage': {
      getItem: async (key) => storage.get(key) ?? null,
      setItem: async (key, value) => { storage.set(key, value); },
      removeItem: async (key) => { storage.delete(key); },
    },
    './registrasiPush': { daftarkanPerangkat: async () => status },
    '../../services/notifikasiService': {
      hapusTokenPerangkat: async (...args) => { deletes.push(args); },
    },
  };
  const filename = path.resolve(__dirname, '../src/features/notifikasi/sinkronisasiPush.ts');
  assert.deepEqual(await load(filename, adapters).sinkronkanPerangkat('student', 'android', true, () => true), status);
  assert.deepEqual(deletes, [['student', 'ExpoPushToken[this-device]']]);
  assert.equal(storage.size, 0);
  // Tanpa token tersimpan tidak ada yang dihapus; permintaan yang sudah tidak aktif tidak menyentuh apa pun.
  storage.set('@prakti/push/student', 'ExpoPushToken[late]');
  status = { kind: 'izin_ditolak', bisaDimintaLagi: false };
  assert.deepEqual(await load(filename, adapters).sinkronkanPerangkat('student', 'android', false, () => false), status);
  assert.equal(deletes.length, 1);
  assert.equal(storage.size, 1);
});

test('channel setup failure does not block permission check, and Android falls back to PermissionsAndroid', async () => {
  const calls = [];
  const channelError = load(registration, {
    'react-native': { Platform: { OS: 'android', Version: 34 } },
    'expo-notifications': {
      AndroidImportance: { HIGH: 4 }, IosAuthorizationStatus: { PROVISIONAL: 3 },
      setNotificationChannelAsync: async () => { throw new Error('channel unsupported'); },
      getPermissionsAsync: async () => { calls.push('permission'); return { granted: true, canAskAgain: true }; },
      requestPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
    },
  });
  assert.deepEqual(await channelError.daftarkanPerangkat(), { kind: 'aktif' });
  assert.deepEqual(calls, ['permission']);

  const androidFallback = load(registration, {
    'react-native': {
      Platform: { OS: 'android', Version: 33 },
      PermissionsAndroid: {
        PERMISSIONS: { POST_NOTIFICATIONS: 'android.permission.POST_NOTIFICATIONS' },
        RESULTS: { GRANTED: 'granted', DENIED: 'denied', NEVER_ASK_AGAIN: 'never_ask_again' },
        check: async () => false,
        request: async () => 'granted',
      },
    },
    'expo-notifications': {
      AndroidImportance: { HIGH: 4 }, IosAuthorizationStatus: { PROVISIONAL: 3 },
      setNotificationChannelAsync: async () => {},
      getPermissionsAsync: async () => { throw new Error('native unavailable'); },
      requestPermissionsAsync: async () => { throw new Error('native unavailable'); },
    },
  });
  assert.deepEqual(await androidFallback.daftarkanPerangkat(true), { kind: 'aktif' });
  assert.deepEqual(await androidFallback.daftarkanPerangkat(false), { kind: 'izin_ditolak', bisaDimintaLagi: true });
});
