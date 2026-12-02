import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  onIdTokenChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  reload,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';

import type { CurrentUser, Role } from '../types';
import { isRole, ROLE_LABELS } from '../features/auth/roles';
import { auth, db } from './firebase';

export type UserRole = Role;

export interface UserProfile {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  nimOrCode: string;
  createdAt?: unknown;
}

/** Kode error buatan aplikasi (bukan dari Firebase). */
const PROFILE_NOT_FOUND = 'app/profile-not-found';

class AppAuthError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

/**
 * Menerjemahkan kode error Firebase Auth / Firestore ke pesan berbahasa Indonesia (SRS-007)
 */
export function formatAuthError(errorCode: string, context?: { role?: UserRole }): string {
  switch (errorCode) {
    case 'auth/invalid-email':
      return 'Format email tidak valid.';
    case 'auth/missing-password':
      return 'Kata sandi wajib diisi.';
    case 'auth/user-disabled':
      return 'Akun ini telah dinonaktifkan.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Email atau kata sandi salah.';
    case 'auth/email-already-in-use':
      return 'Email ini sudah dipakai dengan kata sandi lain. Silakan masuk, atau gunakan Lupa kata sandi.';
    case 'app/account-exists':
      return 'Akun dengan email ini sudah lengkap. Silakan masuk.';
    case 'auth/weak-password':
      return 'Kata sandi terlalu lemah (minimal 6 karakter).';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan gagal. Tunggu beberapa saat lalu coba lagi.';
    case 'auth/network-request-failed':
    case 'unavailable':
      return 'Gagal terhubung ke internet. Periksa koneksi Anda.';
    case 'permission-denied':
      if (context?.role === 'asprak')
        return 'Email ini belum didaftarkan sebagai Asprak. Minta Aslab mendaftarkannya di menu Impor Asprak, lalu tekan Lanjutkan lagi.';
      return context?.role === 'aslab'
        ? `Email ini belum terdaftar sebagai ${ROLE_LABELS.aslab}. Hubungi koordinator untuk didaftarkan, lalu tekan Lanjutkan lagi.`
        : 'Akses ditolak. Data pendaftaran tidak valid.';
    case 'app/role-needs-migration':
      return 'Peran akun lama belum dimigrasikan. Hubungi koordinator; akun dan data Anda tetap tersimpan.';
    case 'app/email-verification-required':
      return 'Verifikasi email staf dahulu, lalu tekan Saya sudah verifikasi. Akun dan data tetap tersimpan.';
    case PROFILE_NOT_FOUND:
      return 'Pendaftaran akun ini belum selesai. Buka Buat Akun lalu daftar lagi dengan email dan kata sandi yang sama.';
    default:
      return 'Terjadi kesalahan autentikasi. Silakan coba lagi.';
  }
}

/**
 * Mengubah profil Firestore menjadi bentuk user yang dipakai state aplikasi.
 */
export function toCurrentUser(profile: UserProfile): CurrentUser {
  if (!isRole(profile.role)) throw new AppAuthError('app/role-needs-migration', 'Peran akun belum didukung.');
  if (profile.role !== 'praktikan') {
    return { role: profile.role, asisten: { id: profile.uid, nama: profile.name } };
  }
  return {
    role: 'praktikan',
    praktikan: { id: profile.uid, nama: profile.name, nim: profile.nimOrCode },
  };
}

const draftKey = (uid: string) => `prakti:registrasi-staf:${uid}`;

export async function pendingStaffRegistration(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  const profile = await getUserProfile(user.uid);
  return !profile || (profile.role !== 'praktikan' && !user.emailVerified);
}

export async function resendStaffVerification(): Promise<void> {
  if (!auth.currentUser) throw new AppAuthError(PROFILE_NOT_FOUND, 'Masuk kembali untuk melanjutkan.');
  await sendEmailVerification(auth.currentUser);
}

// A draft is local only and never grants a role. Rules verify Auth email ownership and whitelist.
export async function completeStaffRegistration(fallback?: { name: string; role: UserRole; nimOrCode: string }): Promise<UserProfile> {
  const user = auth.currentUser;
  if (!user) throw new AppAuthError(PROFILE_NOT_FOUND, 'Masuk kembali untuk melanjutkan.');
  await reload(user);
  await user.getIdToken(true);
  if (!user.emailVerified) throw new AppAuthError('app/email-verification-required', 'Email belum terverifikasi.');
  const existing = await getUserProfile(user.uid);
  if (existing) {
    if (!isRole(existing.role)) throw new AppAuthError('app/role-needs-migration', 'Peran akun lama harus dimigrasikan.');
    return existing;
  }
  const saved = await AsyncStorage.getItem(draftKey(user.uid));
  const draft = saved ? JSON.parse(saved) as UserProfile : fallback;
  if (!draft || !isRole(draft.role) || draft.role === 'praktikan' || !draft.name.trim() || !draft.nimOrCode.trim())
    throw new AppAuthError('app/profile-not-found', 'Lengkapi nama, kode, dan peran staf untuk melanjutkan.');
  const profile: UserProfile = { uid: user.uid, email: user.email ?? '', name: draft.name.trim(), role: draft.role, nimOrCode: draft.nimOrCode.trim() };
  try {
    await setDoc(doc(db, 'users', user.uid), { ...profile, createdAt: serverTimestamp() });
  } catch (error) {
    // Sertakan peran yang diminta agar pesan penolakan daftar putih menyebut peran yang benar.
    if (error && typeof error === 'object') Object.assign(error, { role: draft.role });
    throw error;
  }
  await AsyncStorage.removeItem(draftKey(user.uid));
  return profile;
}

/**
 * Akun Auth yang sudah dibuat tetapi profilnya belum tersimpan (mis. staf yang belum masuk daftar putih,
 * atau koneksi putus di tengah pendaftaran) dilanjutkan dengan email + kata sandi yang sama,
 * alih-alih berhenti di pesan "Email sudah terdaftar".
 */
async function akunAuthUntukDaftar(email: string, pass: string): Promise<{ user: User; baru: boolean }> {
  try {
    return { user: (await createUserWithEmailAndPassword(auth, email, pass)).user, baru: true };
  } catch (error) {
    if ((error as { code?: string })?.code !== 'auth/email-already-in-use') throw error;
    let user: User;
    try {
      user = (await signInWithEmailAndPassword(auth, email, pass)).user;
    } catch {
      throw new AppAuthError('auth/email-already-in-use', 'Email sudah dipakai dengan kata sandi lain.');
    }
    if (await getUserProfile(user.uid)) {
      await signOut(auth);
      throw new AppAuthError('app/account-exists', 'Akun sudah lengkap. Silakan masuk.');
    }
    return { user, baru: false };
  }
}

export async function registerUser(email: string, pass: string, name: string, role: UserRole, nimOrCode: string): Promise<UserProfile> {
  if (!isRole(role)) throw new AppAuthError('permission-denied', 'Peran tidak valid.');
  const { user, baru } = await akunAuthUntukDaftar(email.trim().toLowerCase(), pass);
  const profile: UserProfile = { uid: user.uid, email: user.email ?? email.trim().toLowerCase(), name: name.trim(), role, nimOrCode: nimOrCode.trim() };
  if (role !== 'praktikan') {
    await AsyncStorage.setItem(draftKey(profile.uid), JSON.stringify(profile));
    // Akun lama yang emailnya sudah terverifikasi langsung dilanjutkan; rules tetap memeriksa daftar putih.
    if (!baru && user.emailVerified) return completeStaffRegistration();
    await sendEmailVerification(user);
    throw new AppAuthError('app/email-verification-required', 'Verifikasi email sebelum melanjutkan registrasi staf.');
  }
  try {
    await setDoc(doc(db, 'users', profile.uid), { ...profile, createdAt: serverTimestamp() });
  } catch (error) {
    // Akun baru dibersihkan; akun lama cukup dikeluarkan agar bisa dicoba lagi.
    if (baru) await deleteUser(user).catch(() => signOut(auth));
    else await signOut(auth);
    throw error;
  }
  await AsyncStorage.removeItem(draftKey(profile.uid));
  return profile;
}

export async function loginUser(email: string, pass: string): Promise<UserProfile> {
  const { user } = await signInWithEmailAndPassword(auth, email.trim(), pass);
  const profile = await getUserProfile(user.uid);
  if (!profile) {
    // Tanpa draf pendaftaran di perangkat ini, peran yang diminta tidak diketahui: arahkan ke Buat Akun.
    if (!(await AsyncStorage.getItem(draftKey(user.uid)))) {
      await signOut(auth);
      throw new AppAuthError(PROFILE_NOT_FOUND, 'Pendaftaran belum selesai.');
    }
    if (!user.emailVerified) throw new AppAuthError('app/email-verification-required', 'Lanjutkan verifikasi email.');
    return completeStaffRegistration();
  }
  if (!isRole(profile.role)) {
    await signOut(auth);
    throw new AppAuthError('app/role-needs-migration', 'Peran akun lama harus dimigrasikan.');
  }
  if (profile.role !== 'praktikan' && !user.emailVerified)
    throw new AppAuthError('app/email-verification-required', 'Verifikasi kepemilikan email staf.');
  return profile;
}

/** Mengirim tautan atur ulang kata sandi ke email pengguna. */
export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

/**
 * Logout pengguna (SRS-007)
 */
export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

/**
 * Mengambil profil pengguna dari Firestore berdasarkan UID
 */
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const userDoc = await getDocFromServer(doc(db, 'users', uid));
  if (!userDoc.exists()) return null;
  const profile = userDoc.data() as UserProfile;
  if (profile.uid !== uid) throw new AppAuthError('permission-denied', 'UID profil tidak cocok.');
  return profile;
}

/**
 * Memantau perubahan status login pengguna secara real-time
 */
export function subscribeAuth(callback: (user: User | null) => void) {
  return onIdTokenChanged(auth, callback);
}
