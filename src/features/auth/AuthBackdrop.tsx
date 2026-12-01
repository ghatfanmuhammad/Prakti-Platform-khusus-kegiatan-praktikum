import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { colors } from '../../theme';

/** Warna dasar latar; dipakai juga sebagai warna di balik lembar form. */
export const BACKDROP_BASE = '#E7EBFA';

/**
 * Latar terang PRAKTI (putih → biru muda, senada layar Welcome) dengan pola
 * garis lengkung navy yang samar dan cahaya kuning lembut dari bintang logo.
 */
export function AuthBackdrop() {
  const rings = Array.from({ length: 34 }, (_, i) => 60 + i * 16);
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 400 800" preserveAspectRatio="xMidYMin slice">
      <Defs>
        <LinearGradient id="soft" x1="0" y1="0" x2="0.3" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.35" stopColor="#F1F3FC" />
          <Stop offset="1" stopColor={BACKDROP_BASE} />
        </LinearGradient>
        <RadialGradient id="gold" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={colors.accent} stopOpacity="0.22" />
          <Stop offset="1" stopColor={colors.accent} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect width="400" height="800" fill="url(#soft)" />
      <Circle cx="330" cy="40" r="230" fill="url(#gold)" />
      <G fill="none" stroke={colors.navy} strokeWidth="0.8">
        {rings.map((r, i) => (
          <Circle key={r} cx="420" cy="-60" r={r} strokeOpacity={0.09 - i * 0.002} />
        ))}
      </G>
    </Svg>
  );
}
