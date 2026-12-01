import { Image, Platform, StyleSheet, Text, View } from 'react-native';

import { colors } from '../../theme';

interface Props {
  /** Lebar logo dalam piksel; ukuran teks ikut menyesuaikan. */
  size?: number;
  /** `light` untuk latar navy: logo diberi lencana putih, teks putih. */
  tone?: 'dark' | 'light';
}

const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Times New Roman", serif' });
const LOGO_RATIO = 789 / 735;

/** Logo + nama PRAKTI + keterangan, dipakai sama di semua layar autentikasi. */
export function BrandLockup({ size = 150, tone = 'dark' }: Props) {
  // Teks tidak ikut mengecil di bawah ~90% agar tetap terbaca saat logo kecil.
  const k = Math.max(size / 150, 0.9);
  const light = tone === 'light';
  const logo = (
    <Image
      source={require('../../../assets/logo-prakti.png')}
      style={{ width: size, height: size * LOGO_RATIO }}
      resizeMode="contain"
    />
  );

  return (
    <View style={styles.root} accessible accessibilityLabel="PRAKTI, Platform Khusus Kegiatan Praktikum, Universitas Diponegoro">
      {light ? (
        <View style={[styles.badge, { padding: size * 0.24, borderRadius: size * 0.42 }]}>{logo}</View>
      ) : (
        logo
      )}
      <Text style={[styles.name, light && styles.onNavy, { fontSize: 52 * k, lineHeight: 60 * k, marginTop: 14 * k }]}>PRAKTI</Text>
      <Text style={[styles.tagline, light && styles.onNavy, { fontSize: 15 * k, lineHeight: 20 * k }]}>
        Platform Khusus Kegiatan Praktikum
      </Text>
      <Text style={[styles.campus, light && styles.onNavyMuted, { fontSize: 14 * k, lineHeight: 19 * k }]}>
        Universitas Diponegoro
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  badge: {
    backgroundColor: colors.surface,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } },
      android: { elevation: 10 },
      default: { boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)' },
    }),
  },
  name: { fontFamily: serif, fontWeight: '700', color: colors.navyDeep, letterSpacing: 1 },
  tagline: { fontWeight: '600', color: colors.navyDeep, textAlign: 'center' },
  campus: { fontWeight: '500', color: colors.neutralDot, textAlign: 'center', marginTop: 2 },
  onNavy: { color: colors.textOnNavy },
  onNavyMuted: { color: colors.textOnNavyMuted },
});
