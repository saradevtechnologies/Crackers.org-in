import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Note, Title, s } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { C, ORDER_STATUS, inr } from '@/lib/theme';

interface O {
  id: string;
  order_no: string;
  total: number;
  status: string;
  created_at: string;
}

/** The customer's own orders (row level security returns only theirs). */
export default function Orders() {
  const [orders, setOrders] = useState<O[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    const { data, error: e } = await supabase.from('orders').select('id, order_no, total, status, created_at').order('created_at', { ascending: false }).limit(100);
    setRefreshing(false);
    setError(e ? "Couldn't load your orders. Pull down to try again." : null);
    setOrders((data as O[] | null) ?? []);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <SafeAreaView style={s.screen} edges={['top', 'left', 'right']}>
      <FlatList
        data={orders}
        keyExtractor={(o) => o.id}
        contentContainerStyle={s.pad}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={C.maroon} />}
        ListHeaderComponent={
          <View style={{ gap: 10 }}>
            <Title>My orders</Title>
            <Note msg={error} />
          </View>
        }
        ListEmptyComponent={refreshing ? undefined : <Text style={s.muted}>No orders yet.</Text>}
        renderItem={({ item: o }) => (
          <View style={s.card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.label}>{o.order_no}</Text>
              <Text style={[s.label, { color: C.maroon }]}>{inr(o.total)}</Text>
            </View>
            <Text style={s.muted}>
              {ORDER_STATUS[o.status] ?? o.status} · {new Date(o.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
            </Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}
