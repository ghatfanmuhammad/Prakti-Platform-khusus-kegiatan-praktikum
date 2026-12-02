import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { colors, radius, spacing, typography } from '../../theme';
import { BrandLockup } from './BrandLockup';

interface Props {
  onCreateAccount: () => void;
  onLogin: () => void;
}

/** Latar putih yang memudar halus ke biru muda di bawah, selaras dengan warna logo. */
function Background() {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.55" stopColor="#FAFBFE" />
          <Stop offset="1" stopColor="#E7EBFA" />
        </LinearGradient>
      </Defs>
      <Rect width="100" height="100" fill="url(#bg)" />
    </Svg>
  );
}

export function WelcomeView({ onCreateAccount, onLogin }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <Background />
      <View style={[styles.content, { paddingTop: insets.top + spacing.xl * 2, paddingBottom: insets.bottom + spacing.xl }]}>
        <View style={styles.intro}>
          <Text style={styles.title}>Selamat Datang</Text>
          <Text style={styles.lead}>
            Kelola presensi, izin, dan administrasi praktikum dalam satu aplikasi.
          </Text>
        </View>

        <BrandLockup size={150} />

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
            onPress={onCreateAccount}
          >
            <Text style={styles.primaryText}>Buat Akun</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
            onPress={onLogin}
          >
            <Text style={styles.secondaryText}>Masuk</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { flex: 1, paddingHorizontal: spacing.xl, justifyContent: 'space-between' },

  intro: { alignItems: 'center' },
  title: { fontSize: 28, lineHeight: 36, fontWeight: '800', color: colors.navyDeep, marginBottom: spacing.sm },
  lead: { ...typography.body, fontSize: 14, lineHeight: 20, color: colors.textSecondary, textAlign: 'center', maxWidth: 290 },

  actions: { gap: spacing.md },
  primaryBtn: {
    backgroundColor: colors.navy,
    borderRadius: radius.md,
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryText: { ...typography.button, fontSize: 16, color: colors.textOnNavy },
  secondaryBtn: {
    borderRadius: radius.md,
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.navy,
    backgroundColor: colors.surface,
  },
  secondaryText: { ...typography.button, fontSize: 16, color: colors.navy },
  pressed: { opacity: 0.85 },
});
