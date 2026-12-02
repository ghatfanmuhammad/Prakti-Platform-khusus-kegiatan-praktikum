import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { colors } from '../theme';
import type { IconName } from './icons';

/**
 * Ikon menu dua warna: garis navy, dengan satu bagian kecil diisi kuning lembut.
 * Ikon yang belum punya versi dua warna jatuh ke Ionicons garis navy biasa.
 */
const N = colors.navy;
const Y = colors.accentSoft;
const garis = { stroke: N, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;
const isi = { ...garis, fill: Y } as const;

const IKON: Partial<Record<IconName, ReactNode>> = {
  'calendar-outline': (
    <>
      <Path d="M3.5 10h17v8a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18z" fill={Y} />
      <Rect x={3.5} y={5} width={17} height={15.5} rx={2.5} {...garis} />
      <Path d="M3.5 10h17" {...garis} />
      <Path d="M8 3v4M16 3v4" {...garis} />
      <Path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" {...garis} strokeWidth={2.4} />
    </>
  ),
  'qr-code-outline': (
    <>
      <Rect x={3.5} y={3.5} width={7} height={7} rx={1.5} {...isi} />
      <Rect x={13.5} y={3.5} width={7} height={7} rx={1.5} {...isi} />
      <Rect x={3.5} y={13.5} width={7} height={7} rx={1.5} {...isi} />
      <Path d="M7 7h.01M17 7h.01M7 17h.01" {...garis} strokeWidth={2.6} />
      <Path d="M14 14h2.5v2.5M20 14v.01M14 20h.01M17.5 17.5H20V20h-2.5z" {...garis} />
    </>
  ),
  'map-outline': (
    <>
      <Path d="M3.5 6.5 9 4.5v13l-5.5 2z" fill={Y} />
      <Path d="M15 6.5l5.5-2v13l-5.5 2z" fill={Y} />
      <Path d="M9 4.5 3.5 6.5v13l5.5-2 6 2 5.5-2v-13L15 6.5zM9 4.5v13M15 6.5v13" {...garis} />
    </>
  ),
  'time-outline': (
    <>
      <Path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill={Y} />
      <Circle cx={12} cy={12} r={8.5} {...garis} />
      <Path d="M12 7v5l3.5 2" {...garis} />
    </>
  ),
  'document-text-outline': (
    <>
      <Path d="M6.5 3.5h7l4 4v13h-11z" {...garis} />
      <Path d="M13.5 3.5v4h4z" {...isi} />
      <Rect x={8.5} y={10} width={7} height={5.5} rx={1} {...isi} />
      <Path d="M8.5 18h7" {...garis} />
    </>
  ),
  'wallet-outline': (
    <>
      <Path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H17v2.5z" {...isi} />
      <Rect x={4} y={7.5} width={16.5} height={12} rx={2.5} {...garis} />
      <Path d="M20.5 11h-4.5a2.5 2.5 0 0 0 0 5h4.5z" {...isi} />
      <Path d="M16 13.5h.01" {...garis} strokeWidth={2.4} />
    </>
  ),
  'list-outline': (
    <>
      <Path d="M4 6.5h.01M4 12h.01M4 17.5h.01" {...garis} strokeWidth={2.6} />
      <Rect x={8} y={5} width={12} height={3} rx={1} {...isi} />
      <Rect x={8} y={10.5} width={12} height={3} rx={1} {...isi} />
      <Rect x={8} y={16} width={12} height={3} rx={1} {...isi} />
    </>
  ),
  'person-outline': (
    <>
      <Circle cx={12} cy={8} r={4.5} {...isi} />
      <Path d="M4.5 20.5a7.5 7.5 0 0 1 15 0z" {...garis} />
    </>
  ),
  'people-outline': (
    <>
      <Circle cx={16.5} cy={8} r={3} {...garis} />
      <Path d="M15 14.2a5.5 5.5 0 0 1 7 5.3" {...garis} />
      <Circle cx={9} cy={9} r={3.5} {...isi} />
      <Path d="M2.5 20.5a6.5 6.5 0 0 1 13 0" {...garis} />
    </>
  ),
  'stats-chart-outline': (
    <>
      <Rect x={3.5} y={12} width={4} height={8} rx={1} {...isi} />
      <Rect x={10} y={4} width={4} height={16} rx={1} {...garis} />
      <Rect x={16.5} y={8.5} width={4} height={11.5} rx={1} {...isi} />
    </>
  ),
  'business-outline': (
    <>
      <Path d="M15 10h3.5a1.5 1.5 0 0 1 1.5 1.5v9h-5z" fill={Y} />
      <Path d="M4 20.5V5.5A1.5 1.5 0 0 1 5.5 4h8A1.5 1.5 0 0 1 15 5.5v15M15 10h3.5a1.5 1.5 0 0 1 1.5 1.5v9M2.5 20.5h19" {...garis} />
      <Path d="M7.5 8h4M7.5 11.5h4" {...garis} />
      <Rect x={7.75} y={15} width={3.5} height={5.5} rx={0.6} {...isi} />
    </>
  ),
  'cloud-upload-outline': (
    <>
      <Path d="M7.5 18.5H7a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.5 4.5 0 0 1-.5 9h-.5" {...isi} />
      <Path d="M12 20v-8M9 14.5l3-3 3 3" {...garis} />
    </>
  ),
  'school-outline': (
    <>
      <Path d="M12 4 2.5 9 12 14l9.5-5z" {...isi} />
      <Path d="M6.5 11.2v4.3c0 1.7 2.5 3.5 5.5 3.5s5.5-1.8 5.5-3.5v-4.3M21.5 9v6" {...garis} />
    </>
  ),
};

export function DuoIcon({ name, size = 26 }: { name: IconName; size?: number }) {
  const gambar = IKON[name];
  if (!gambar) return <Ionicons name={name} size={size - 2} color={N} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {gambar}
    </Svg>
  );
}
