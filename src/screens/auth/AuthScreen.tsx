import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ROLE_LABELS } from '../../features/auth/roles';
import { usePrakti } from '../../context/PraktiContext';
import {
  completeStaffRegistration,
  pendingStaffRegistration,
  resendStaffVerification,
  formatAuthError,
  loginUser,
  registerUser,
  toCurrentUser,
  type UserRole,
} from '../../services/authService';
import { cardShadow, colors, radius, spacing, typography } from '../../theme';

interface Props {
  onBypassDemo?: () => void;
}

export function AuthScreen({ onBypassDemo }: Props) {
  const insets = useSafeAreaInsets();
  const { masuk } = usePrakti();

  const [mode, setMode] = useState<'login' | 'register'>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('praktikan');
  const [nimOrCode, setNimOrCode] = useState('');

  const [verification, setVerification] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => { let active = true; pendingStaffRegistration().then((value) => { if (active) setVerification(value); }).catch(() => {}); return () => { active = false; }; }, []);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async () => {
    setErrorMessage(null);

    if (!email.trim() || !password.trim()) {
      setErrorMessage('Email dan kata sandi wajib diisi.');
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setErrorMessage('Nama lengkap wajib diisi.');
        return;
      }
      if (!nimOrCode.trim()) {
        setErrorMessage(
          role === 'praktikan' ? 'NIM wajib diisi.' : 'Kode Staf wajib diisi.',
        );
        return;
      }
    }

    setLoading(true);

    try {
      const profile =
        mode === 'login'
          ? await loginUser(email, password)
          : await registerUser(email, password, name, role, nimOrCode);
      masuk(toCurrentUser(profile));
    } catch (err: any) {
      if (err?.code === 'app/email-verification-required' || err?.code === 'app/profile-not-found') setVerification(true);
      const pesan = formatAuthError(err?.code ?? '', {
        role: mode === 'register' ? role : undefined,
      });
      setErrorMessage(pesan);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}
    >
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.xl }]}>
        <View style={styles.header}>
          <Text style={styles.logo}>PRAKTI</Text>
          <Text style={styles.tagline}>Autentikasi Kegiatan Praktikum</Text>
        </View>

        <View style={styles.tabContainer}>
          <Pressable
            style={[styles.tabBtn, mode === 'login' && styles.tabBtnActive]}
            onPress={() => {
              setMode('login');
              setErrorMessage(null);
            }}
          >
            <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>
              Masuk
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tabBtn, mode === 'register' && styles.tabBtnActive]}
            onPress={() => {
              setMode('register');
              setErrorMessage(null);
            }}
          >
            <Text style={[styles.tabText, mode === 'register' && styles.tabTextActive]}>
              Daftar Akun
            </Text>
          </Pressable>
        </View>

        {errorMessage ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={20} color={colors.danger} />
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {verification && <View style={styles.formCard}>
          <Text style={styles.fieldLabel}>Verifikasi email staf</Text>
          <Text style={styles.tagline}>Buka tautan di email Anda. Setelah terverifikasi, lanjutkan dengan akun dan UID yang sama. Jika data pendaftaran belum tersimpan di perangkat ini, isi nama, kode, dan peran pada formulir Daftar Akun.</Text>
          {notice ? <Text accessibilityLiveRegion="polite">{notice}</Text> : null}
          <Pressable disabled={loading} style={styles.submitBtn} onPress={async () => {
            setLoading(true); setErrorMessage(null);
            try { const profile = await completeStaffRegistration({ name, role, nimOrCode }); masuk(toCurrentUser(profile)); }
            catch (err: any) { setErrorMessage(formatAuthError(err?.code, { role })); }
            finally { setLoading(false); }
          }}><Text style={styles.submitBtnText}>Saya sudah verifikasi · Lanjutkan</Text></Pressable>
          <Pressable disabled={loading} style={styles.bypassBtn} onPress={async () => {
            setLoading(true);
            try { await resendStaffVerification(); setNotice('Tautan verifikasi dikirim. Periksa kotak masuk dan spam.'); }
            catch (err: any) { setErrorMessage(formatAuthError(err?.code)); }
            finally { setLoading(false); }
          }}><Text style={styles.bypassText}>Kirim ulang email verifikasi</Text></Pressable>
        </View>}
        <View style={styles.formCard}>
          {mode === 'register' && (
            <>
              <Text style={styles.fieldLabel}>Peran Pengguna:</Text>
              <View style={styles.roleToggleRow}>
                {(['praktikan', 'asprak', 'aslab'] as const).map((value) => (
                  <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: role === value }}
                    style={[styles.roleBtn, role === value && styles.roleBtnActive]} onPress={() => setRole(value)}>
                    <Text style={[styles.roleBtnText, role === value && styles.roleBtnTextActive]}>{ROLE_LABELS[value]}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Nama Lengkap:</Text>
              <TextInput
                style={styles.input}
                placeholder="cth. Felicia Amanda"
                placeholderTextColor={colors.textSecondary}
                value={name}
                onChangeText={setName}
              />

              <Text style={styles.fieldLabel}>
                {role === 'praktikan' ? 'Nomor Induk Mahasiswa (NIM):' : 'Kode Staf:'}
              </Text>
              <TextInput
                style={styles.input}
                placeholder={
                  role === 'praktikan'
                    ? 'cth. 1301213000'
                    : role === 'aslab'
                      ? 'cth. ASL-01'
                      : 'cth. ASP-01'
                }
                placeholderTextColor={colors.textSecondary}
                value={nimOrCode}
                onChangeText={setNimOrCode}
              />
            </>
          )}

          <Text style={styles.fieldLabel}>Email:</Text>
          <TextInput
            style={styles.input}
            placeholder="cth. user@university.ac.id"
            placeholderTextColor={colors.textSecondary}
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />

          <Text style={styles.fieldLabel}>Kata Sandi:</Text>
          <TextInput
            style={styles.input}
            placeholder="Minimal 6 karakter"
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />

          <Pressable
            disabled={loading}
            style={[styles.submitBtn, loading && styles.submitBtnDisabled]}
            onPress={handleSubmit}
          >
            {loading ? (
              <ActivityIndicator color={colors.surface} />
            ) : (
              <Text style={styles.submitBtnText}>
                {mode === 'login' ? 'Masuk ke Aplikasi' : 'Daftarkan Akun'}
              </Text>
            )}
          </Pressable>
        </View>

        {__DEV__ && onBypassDemo && (
          <Pressable style={styles.bypassBtn} onPress={onBypassDemo}>
            <Text style={styles.bypassText}>Gunakan Data Dummy Demo &rarr;</Text>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl },

  header: { alignItems: 'center', marginBottom: spacing.xl },
  logo: { ...typography.display, color: colors.navy, letterSpacing: 2 },
  tagline: { ...typography.body, color: colors.textSecondary, marginTop: spacing.xs },

  tabContainer: {
    flexDirection: 'row',
    backgroundColor: colors.tile,
    borderRadius: radius.md,
    padding: 4,
    marginBottom: spacing.md,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: radius.sm,
  },
  tabBtnActive: { backgroundColor: colors.surface, ...cardShadow },
  tabText: { ...typography.button, color: colors.textSecondary },
  tabTextActive: { color: colors.navy, fontWeight: '700' },

  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.dangerBg,
    borderColor: colors.dangerBorder,
    borderWidth: 1,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  errorText: { ...typography.caption, color: colors.danger, flex: 1 },

  formCard: {
    backgroundColor: colors.surface,
    padding: spacing.lg,
    borderRadius: radius.lg,
    ...cardShadow,
  },
  fieldLabel: { ...typography.caption, color: colors.textPrimary, fontWeight: '600', marginBottom: 6, marginTop: spacing.sm },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    ...typography.body,
    color: colors.textPrimary,
  },

  roleToggleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  roleBtn: {
    flexGrow: 1,
    minWidth: 92,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  roleBtnActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  roleBtnText: { ...typography.button, color: colors.navy, fontSize: 13 },
  roleBtnTextActive: { color: colors.surface },

  submitBtn: {
    backgroundColor: colors.navy,
    paddingVertical: 14,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.lg,
  },
  submitBtnDisabled: { opacity: 0.7 },
  submitBtnText: { ...typography.button, color: colors.surface, fontSize: 15 },

  bypassBtn: { marginTop: spacing.xl, alignItems: 'center' },
  bypassText: { ...typography.caption, color: colors.textSecondary, textDecorationLine: 'underline' },
});
