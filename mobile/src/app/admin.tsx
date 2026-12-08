import { router } from 'expo-router';
import { Text } from 'react-native';
import { Button, Screen, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/** Admins work on the website only. */
export default function Admin() {
  const { signOut } = useAuth();
  return (
    <Screen>
      <Title>Admin</Title>
      <Text style={s.muted}>The admin panel is on the website: crackers.org.in/admin. This app is for customers and sellers.</Text>
      <Button
        title="Log out"
        variant="ghost"
        onPress={async () => {
          await signOut();
          router.replace('/login');
        }}
      />
    </Screen>
  );
}
