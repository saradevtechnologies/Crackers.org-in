import { router } from 'expo-router';
import { Text } from 'react-native';
import { Button, Card, Screen, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/** Account tab for customers and sellers: who is signed in, and sign out. */
export function AccountScreen({ extra }: { extra?: string }) {
  const { me, session, signOut } = useAuth();
  return (
    <Screen>
      <Title>Account</Title>
      <Card>
        <Text style={s.label}>{me?.full_name || 'No name yet'}</Text>
        <Text style={s.muted}>{me?.phone || session?.user.email || ''}</Text>
        {extra ? <Text style={s.small}>{extra}</Text> : null}
      </Card>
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
