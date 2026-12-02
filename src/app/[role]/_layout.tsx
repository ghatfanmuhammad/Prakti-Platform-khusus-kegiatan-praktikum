import { Redirect, Stack, router, useLocalSearchParams, usePathname } from 'expo-router';
import { View } from 'react-native';
import { BottomBar } from '../../components/BottomBar';
import { usePrakti } from '../../context/PraktiContext';
import { CheckInFlowProvider, useCheckInFlow } from '../../features/praktikan/CheckInFlow';

/** Bar bawah hanya tampil di Beranda dan Profil, seperti tab bar sebelumnya. */
function RoleBottomBar({ role }: { role: string }) {
  const pathname = usePathname();
  const { mulai } = useCheckInFlow();
  const onHome = pathname === `/${role}`;
  const onProfile = pathname === `/${role}/profile`;
  if (!onHome && !onProfile) return null;
  return (
    <BottomBar
      items={[
        {
          key: 'beranda',
          label: 'Beranda',
          icon: 'home-outline',
          iconActive: 'home',
          focused: onHome,
          onPress: () => router.replace({ pathname: '/[role]', params: { role } }),
        },
        {
          key: 'profil',
          label: 'Profil',
          icon: 'person-outline',
          iconActive: 'person',
          focused: onProfile,
          onPress: () => router.replace({ pathname: '/[role]/[screen]', params: { role, screen: 'profile' } }),
        },
      ]}
      onCenterPress={role === 'praktikan' ? mulai : undefined}
    />
  );
}

export default function RoleLayout() {
  const { role } = useLocalSearchParams<{ role: string }>();
  const { currentUser } = usePrakti();
  if (!currentUser || currentUser.role !== role) return <Redirect href="/" />;
  return (
    <CheckInFlowProvider>
      <View style={{ flex: 1 }}>
        <Stack screenOptions={{ headerShown: false }} />
        <RoleBottomBar role={role} />
      </View>
    </CheckInFlowProvider>
  );
}
