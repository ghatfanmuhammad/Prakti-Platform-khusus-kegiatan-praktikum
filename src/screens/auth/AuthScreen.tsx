import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ROLE_LABELS } from '../../features/auth/roles';
import { AuthBackdrop, BACKDROP_BASE } from '../../features/auth/AuthBackdrop';
import { WelcomeView } from '../../features/auth/WelcomeView';
import { usePrakti } from '../../context/PraktiContext';
import {
  completeStaffRegistration,
  pendingStaffRegistration,
  resendStaffVerification,
  formatAuthError,
  loginUser,
  logoutUser,
  registerUser,
  sendPasswordReset,
  toCurrentUser,
  type UserRole,
} from '../../services/authService';
import { auth } from '../../services/firebase';
import { colors, radius, spacing, typography } from '../../theme';

interface Props {
  onBypassDemo?: () => void;
}

type Mode = 'welcome' | 'login' | 'register';

/** Kolom isian bergaris tepi seperti desain; opsi ikon mata untuk kata sandi. */
function Field({ secure, ...props }: TextInputProps & { secure?: boolean }) {
  const [hidden, setHidden] = useState(true);
  return (
    <View style={styles.field}>
      <TextInput
        {...props}
        accessibilityLabel={props.accessibilityLabel ?? props.placeholder}
        secureTextEntry={secure && hidden}
        placeholderTextColor={colors.neutralDot}
        style={styles.fieldInput}
      />
      {secure ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hidden ? 'Tampilkan kata sandi' : 'Sembunyikan kata sandi'}
          hitSlop={10}
          onPress={() => setHidden((v) => !v)}
          style={styles.eyeBtn}
        >
          <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={colors.neutralDot} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function AuthScreen({ onBypassDemo }: Props) {
  const insets = useSafeAreaInsets();
  const { masuk } = usePrakti();

  const [mode, setMode] = useState<Mode>('welcome');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('praktikan');
  const [nimOrCode, setNimOrCode] = useState('');

  const [verification, setVerification] = useState(false);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    pendingStaffRegistration()
      .then((value) => {
        if (!active || !value) return;
        setVerification(true);
        // Staf yang sedang verifikasi email langsung dibawa ke form, tidak ke layar sambutan.
        setMode((current) => (current === 'welcome' ? 'login' : current));
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const goTo = (next: Mode) => {
    setMode(next);
    setErrorMessage(null);
    setNotice('');
  };

  // Tombol kembali Android: dari form kembali ke layar sambutan.
  useEffect(() => {
    if (mode === 'welcome') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setMode('welcome');
      setErrorMessage(null);
      return true;
    });
    return () => sub.remove();
  }, [mode]);

  const handleSubmit = async () => {
    setErrorMessage(null);
    setNotice('');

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
      const code = err?.code ?? '';
      if (code === 'app/profile-not-found' && mode === 'login') {
        // Akun Auth ada tetapi profil belum tersimpan: lanjutkan lewat Buat Akun dengan email & sandi yang sama.
        setVerification(false);
        setMode('register');
      } else if (code === 'app/email-verification-required' || code === 'app/profile-not-found') {
        setVerification(true);
      }
      const pesan = formatAuthError(code, {
        role: err?.role ?? (mode === 'register' ? role : undefined),
      });
      setErrorMessage(pesan);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMessage(null);
    setNotice('');
    if (!email.trim()) {
      setErrorMessage('Isi email terlebih dahulu, lalu tekan Lupa kata sandi.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordReset(email);
      setNotice('Tautan atur ulang kata sandi dikirim ke email Anda. Periksa juga folder spam.');
    } catch (err: any) {
      setErrorMessage(formatAuthError(err?.code ?? ''));
    } finally {
      setLoading(false);
    }
  };

  if (mode === 'welcome') {
    return <WelcomeView onCreateAccount={() => goTo('register')} onLogin={() => goTo('login')} />;
  }

  const isLogin = mode === 'login';

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" bounces={false}>
        <View style={[styles.hero, { paddingTop: insets.top + spacing.md }]}>
          <AuthBackdrop />
          <View style={styles.heroRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              hitSlop={10}
              style={styles.backBtn}
              onPress={() => goTo('welcome')}
            >
              <Ionicons name="chevron-back" size={20} color={colors.navy} />
              <Text style={styles.backText}>Kembali</Text>
            </Pressable>
            <View style={styles.heroBadge}>
              <Image
                source={require('../../../assets/logo-prakti.png')}
                style={styles.heroLogo}
                resizeMode="contain"
                accessibilityLabel="Logo PRAKTI"
              />
            </View>
          </View>
        </View>

        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]}>
          <Text style={styles.title}>{isLogin ? 'Selamat Datang Kembali' : 'Buat Akun Kamu'}</Text>
          <Text style={styles.subtitle}>
            {isLogin ? 'Siap melanjutkan kegiatan praktikum? ' : 'Satu akun untuk presensi, izin, dan tagihan praktikum. '}
            <Text style={styles.subtitleStrong}>{isLogin ? 'Semua ada di sini.' : 'Siap mulai?'}</Text>
          </Text>

          {errorMessage ? (
            <View style={[styles.messageBox, styles.errorBox]}>
              <Ionicons name="alert-circle" size={20} color={colors.danger} />
              <Text style={[styles.messageText, { color: colors.danger }]}>{errorMessage}</Text>
            </View>
          ) : null}
          {notice && !verification ? (
            <View style={[styles.messageBox, styles.noticeBox]} accessibilityLiveRegion="polite">
              <Ionicons name="mail-outline" size={20} color={colors.successText} />
              <Text style={[styles.messageText, { color: colors.successText }]}>{notice}</Text>
            </View>
          ) : null}

          {verification && (
            <View style={styles.verifyCard}>
              <Text style={styles.verifyTitle}>Verifikasi email staf</Text>
              <Text style={styles.verifyText}>
                Buka tautan di email Anda. Setelah terverifikasi, lanjutkan dengan akun dan UID yang sama. Jika data
                pendaftaran belum tersimpan di perangkat ini, isi nama, kode, dan peran pada formulir Buat Akun.
              </Text>
              {notice ? <Text style={styles.verifyText} accessibilityLiveRegion="polite">{notice}</Text> : null}
              <Pressable disabled={loading} style={styles.submitBtn} onPress={async () => {
                setLoading(true); setErrorMessage(null);
                try { const profile = await completeStaffRegistration({ name, role, nimOrCode }); masuk(toCurrentUser(profile)); }
                catch (err: any) { setErrorMessage(formatAuthError(err?.code, { role: err?.role ?? role })); }
                finally { setLoading(false); }
              }}><Text style={styles.submitBtnText}>Saya sudah verifikasi · Lanjutkan</Text></Pressable>
              <Pressable disabled={loading} style={styles.linkBtn} onPress={async () => {
                setLoading(true);
                try { await resendStaffVerification(); setNotice('Tautan verifikasi dikirim. Periksa kotak masuk dan spam.'); }
                catch (err: any) { setErrorMessage(formatAuthError(err?.code)); }
                finally { setLoading(false); }
              }}><Text style={styles.linkText}>Kirim ulang email verifikasi</Text></Pressable>
              <Pressable disabled={loading} style={styles.linkBtn} onPress={async () => {
                setLoading(true);
                try { await logoutUser(); setVerification(false); setNotice(''); setErrorMessage(null); }
                finally { setLoading(false); }
              }}>
                <Text style={styles.linkText}>
                  Bukan akun {auth.currentUser?.email ?? 'ini'}? Keluar
                </Text>
              </Pressable>
            </View>
          )}

          <View style={styles.form}>
            {!isLogin && (
              <>
                <Text style={styles.groupLabel}>Daftar sebagai</Text>
                <View style={styles.roleRow}>
                  {(['praktikan', 'asprak', 'aslab'] as const).map((value) => (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: role === value }}
                      style={[styles.roleBtn, role === value && styles.roleBtnActive]}
                      onPress={() => setRole(value)}
                    >
                      <Text style={[styles.roleBtnText, role === value && styles.roleBtnTextActive]}>{ROLE_LABELS[value]}</Text>
                    </Pressable>
                  ))}
                </View>

                <Field placeholder="Nama lengkap" value={name} onChangeText={setName} autoCapitalize="words" />
                <Field
                  placeholder={
                    role === 'praktikan' ? 'NIM (cth. 24060124140171)' : role === 'aslab' ? 'Kode staf (cth. ASL-01)' : 'Kode staf (cth. ASP-01)'
                  }
                  accessibilityLabel={role === 'praktikan' ? 'Nomor Induk Mahasiswa' : 'Kode staf'}
                  value={nimOrCode}
                  onChangeText={setNimOrCode}
                  keyboardType={role === 'praktikan' ? 'number-pad' : 'default'}
                  autoCapitalize="characters"
                />
              </>
            )}

            <Field
              placeholder="Email (cth. nama@students.undip.ac.id)"
              accessibilityLabel="Email"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              value={email}
              onChangeText={setEmail}
            />
            <Field
              secure
              placeholder={isLogin ? 'Kata sandi' : 'Kata sandi (minimal 6 karakter)'}
              accessibilityLabel="Kata sandi"
              autoComplete={isLogin ? 'password' : 'new-password'}
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={handleSubmit}
            />

            {isLogin && (
              <Pressable accessibilityRole="button" hitSlop={8} style={styles.forgotBtn} onPress={handleForgotPassword} disabled={loading}>
                <Text style={styles.forgotText}>Lupa kata sandi?</Text>
              </Pressable>
            )}

            <Pressable
              accessibilityRole="button"
              disabled={loading}
              style={({ pressed }) => [styles.submitBtn, (loading || pressed) && styles.submitBtnDim]}
              onPress={handleSubmit}
            >
              {loading ? (
                <ActivityIndicator color={colors.textOnNavy} />
              ) : (
                <Text style={styles.submitBtnText}>{isLogin ? 'Masuk' : 'Daftar Sekarang'}</Text>
              )}
            </Pressable>
          </View>

          <View style={styles.footer}>
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>PRAKTI · Universitas Diponegoro</Text>
              <View style={styles.dividerLine} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchText}>{isLogin ? 'Belum punya akun?' : 'Sudah punya akun?'}</Text>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => goTo(isLogin ? 'register' : 'login')}>
                <Text style={styles.switchLink}>{isLogin ? 'Buat Akun' : 'Masuk'}</Text>
              </Pressable>
            </View>
            {__DEV__ && onBypassDemo && (
              <Pressable style={styles.linkBtn} onPress={onBypassDemo}>
                <Text style={styles.linkText}>Gunakan Data Dummy Demo &rarr;</Text>
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const SHEET_OVERLAP = 36;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  scroll: { flexGrow: 1, backgroundColor: BACKDROP_BASE },

  hero: { height: 190, paddingHorizontal: spacing.lg, overflow: 'hidden' },
  heroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: spacing.sm, paddingRight: spacing.sm },
  backText: { ...typography.bodyBold, fontSize: 14, color: colors.navy },
  heroBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLogo: { width: 26, height: 28 },

  sheet: {
    flex: 1,
    marginTop: -SHEET_OVERLAP - 20,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl * 1.5,
    ...Platform.select({
      ios: { shadowColor: colors.navy, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: -4 } },
      android: { elevation: 4 },
      default: { boxShadow: '0 -6px 20px rgba(11, 26, 92, 0.07)' },
    }),
  },
  title: { fontSize: 24, lineHeight: 32, fontWeight: '800', color: colors.navyDeep, textAlign: 'center' },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
    paddingHorizontal: spacing.md,
  },
  subtitleStrong: { fontWeight: '700', color: colors.navyDeep },

  messageBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  errorBox: { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
  noticeBox: { backgroundColor: colors.successBg, borderColor: colors.successBorder },
  messageText: { ...typography.caption, flex: 1 },

  verifyCard: {
    backgroundColor: colors.infoBg,
    borderColor: colors.infoBorder,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  verifyTitle: { ...typography.subtitle, color: colors.navyDeep },
  verifyText: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },

  form: { gap: spacing.md },
  groupLabel: { ...typography.captionBold, color: colors.textSecondary },
  roleRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xs },
  roleBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.surface,
  },
  roleBtnActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  roleBtnText: { ...typography.button, fontSize: 13, color: colors.navy },
  roleBtnTextActive: { color: colors.textOnNavy },

  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    minHeight: 52,
  },
  fieldInput: { flex: 1, ...typography.body, fontSize: 14, color: colors.textPrimary, paddingVertical: 14 },
  eyeBtn: { paddingLeft: spacing.sm },

  forgotBtn: { alignSelf: 'flex-end', marginTop: -spacing.xs },
  forgotText: { ...typography.captionBold, color: colors.navy },

  submitBtn: {
    backgroundColor: colors.navy,
    borderRadius: radius.md,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  submitBtnDim: { opacity: 0.8 },
  submitBtnText: { ...typography.button, fontSize: 16, color: colors.textOnNavy },

  footer: { marginTop: 'auto', paddingTop: spacing.xl * 1.5 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { ...typography.caption, fontSize: 11, color: colors.neutralDot },
  switchRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: spacing.md },
  switchText: { ...typography.body, color: colors.textSecondary },
  switchLink: { ...typography.bodyBold, color: colors.navy },

  linkBtn: { marginTop: spacing.md, alignItems: 'center' },
  linkText: { ...typography.caption, color: colors.textSecondary, textDecorationLine: 'underline' },
});
