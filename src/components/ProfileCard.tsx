import { Ionicons } from '@expo/vector-icons';
import { Image, StyleSheet, Text, View } from 'react-native';

import { fotoProfilAkunIni } from '../features/profil/fotoProfil';
import { colors, radius, spacing, typography } from '../theme';

interface Props {
  nama: string;
  /** Baris kuning di bawah nama, misalnya NIM atau jabatan. */
  highlight: string;
  detail: string;
}

export function ProfileCard({ nama, highlight, detail }: Props) {
  const foto = fotoProfilAkunIni();
  return (
    <View style={styles.card}>
      <View style={styles.avatar}>
        {foto ? (
          <Image source={foto} style={styles.foto} accessibilityLabel={`Foto profil ${nama}`} />
        ) : (
          <Ionicons name="person-outline" size={28} color="#E8EBFA" />
        )}
      </View>
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={2}>
          {nama}
        </Text>
        <Text style={styles.highlight}>{highlight}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.navyDeep,
    borderRadius: radius.lg,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.navyMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.lg,
    overflow: 'hidden',
  },
  foto: { width: '100%', height: '100%' },
  text: { flex: 1 },
  name: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: colors.textOnNavy },
  highlight: { ...typography.captionBold, color: colors.accent, marginTop: 2 },
  detail: { ...typography.caption, color: colors.textOnNavyMuted, marginTop: 2 },
});
