import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Loading, Screen, Title, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';

type Result =
  | { ok: true; already_delivered: boolean; order_no: string; shop_id: string; lr: string | null; items: number; handover_code: string }
  | { ok: false; error: string };

const NOTES: Record<string, [string, string]> = {
  login: ['Please log in', 'Log in with the mobile number used for the order.'],
  not_found: ["We couldn't find this parcel", 'Check that you scanned the crackers.org.in label on the box.'],
  revoked: ['This label was replaced', 'The shop printed a new label for this parcel. Scan the newest label, or contact support.'],
  wrong_account: ['This parcel belongs to another account', 'Log in with the mobile number used for the order.'],
  not_dispatched: ['Not dispatched yet', "The seller hasn't dispatched this parcel yet."],
  cancelled: ['This part was cancelled', 'The shop cancelled these items. Check your order for the refund.'],
  too_many: ['Too many tries', 'Please wait a few minutes and scan again.'],
};

/**
 * Opened by the parcel QR (https://crackers.org.in/d/<token>) when the app is installed (app links).
 * Same rules as the website page: only the order's own account can confirm, via /api/delivery/confirm.
 */
export default function ParcelScan() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { loading, session } = useAuth();
  const [r, setR] = useState<Result | null>(null);

  useEffect(() => {
    if (loading || !session || !token) return;
    api<Result>('/api/delivery/confirm', { token }).then(({ data }) => setR(data.ok !== undefined ? data : { ok: false, error: 'server' }));
  }, [loading, session, token]);

  if (loading) return <Loading />;
  if (!session) return <Redirect href="/login" />;
  if (!r) return <Loading />;

  if (!r.ok) {
    const [title, body] = NOTES[r.error] ?? ['Something went wrong', 'Please scan again in a moment.'];
    return (
      <Screen>
        <Title sub={body}>{title}</Title>
        <Button title="Go to my orders" variant="ghost" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Card>
        <Text style={s.muted}>Order {r.order_no}</Text>
        <Text style={[s.label, { color: C.leaf }]}>
          ✅ Shop {r.shop_id}: parcel {r.already_delivered ? 'already ' : ''}delivered
        </Text>
        <Text style={s.muted}>
          {r.items} item{r.items === 1 ? '' : 's'}
          {r.lr ? `, LR ${r.lr}` : ''}
        </Text>
      </Card>
      <Card>
        <Text style={s.muted}>Show this code at the lorry office</Text>
        <View style={{ alignItems: 'center', paddingVertical: 8 }}>
          <Text style={{ fontSize: 40, fontWeight: '800', letterSpacing: 12, color: C.navy }}>{r.handover_code}</Text>
        </View>
      </Card>
      <Button title="Done" onPress={() => router.replace('/')} />
    </Screen>
  );
}
