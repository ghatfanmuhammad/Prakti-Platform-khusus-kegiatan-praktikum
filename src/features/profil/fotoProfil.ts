import type { ImageSourcePropType } from 'react-native';

import { auth } from '../../services/firebase';

/** Foto profil yang dipasang langsung di aplikasi, dicocokkan dengan email akun Firebase. */
const FOTO_PER_EMAIL: Record<string, ImageSourcePropType> = {
  'ghatfanmuhammad@students.undip.ac.id': require('../../../assets/avatars/ghatfan.jpg'),
};

export function fotoProfilAkunIni(): ImageSourcePropType | null {
  const email = auth.currentUser?.email?.trim().toLowerCase();
  return (email && FOTO_PER_EMAIL[email]) || null;
}
