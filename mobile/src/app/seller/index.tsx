import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Note, Title, s } from '@/components/ui';
import { useSeller } from '@/lib/seller';
import { supabase } from '@/lib/supabase';
import { C, SUB_STATUS, inr } from '@/lib/theme';

interface Part {
  id: string;
  status: string;
  subtotal: number;
  ship_name: string;
  ship_city: string;
  ship_pincode: string;
  order_type: 'retail' | 'bulk';
  lr_number: string | null;
  created_at: string;
  order_items: { qty: number }[];
}

const TABS = [
  { key: 'todo', label: 'To do', statuses: ['confirmed', 'packed'] },
  { key: 'way', label: 'On the way', statuses: ['dispatched'] },
  { key: 'done', label: 'Done', statuses: ['delivered', 'cancelled'] },
] as const;

/** The shop's paid orders (row level security returns only this seller's parts). Pack / dispatch come next. */
export default function SellerOrders() {
  const seller = useSeller();
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('todo');
  const [parts, setParts] = useState<Part[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const t = TABS.find((x) => x.key === tab)!;
    setRefreshing(true);
    const { data, error: e } = await supabase
      .from('sub_orders')
      .select('id, status, subtotal, ship_name, ship_city, ship_pincode, order_type, lr_number, created_at, order_items(qty)')
      .eq('seller_id', seller.id)
      .in('status', [...t.statuses])
      .order('created_at', { ascending: tab === 'todo' })
      .limit(50);
    setRefreshing(false);
    setError(e ? "Couldn't load orders. Pull down to try again." : null);
    setParts((data as Part[] | null) ?? []);
  }, [tab, seller.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <SafeAreaView style={s.screen} edges={['top', 'left', 'right']}>
      <FlatList
        data={parts}
        keyExtractor={(p) => p.id}
        contentContainerStyle={s.pad}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={C.maroon} />}
        ListHeaderComponent={
          <View style={{ gap: 10 }}>
            <Title sub={`Shop ${seller.shop_id} · ${seller.company_name}`}>Orders</Title>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {TABS.map((t) => (
                <Pressable
                  key={t.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === t.key }}
                  onPress={() => setTab(t.key)}
                  style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: tab === t.key ? C.maroon : C.line, backgroundColor: tab === t.key ? C.maroon : C.white }}
                >
                  <Text style={{ color: tab === t.key ? C.white : C.text, fontWeight: '600' }}>{t.label}</Text>
                </Pressable>
              ))}
            </View>
            <Note msg={error} />
          </View>
        }
        ListEmptyComponent={refreshing ? undefined : <Text style={s.muted}>Nothing here.</Text>}
        renderItem={({ item: p }) => {
          const boxes = p.order_items.reduce((n, i) => n + i.qty, 0);
          return (
            <View style={s.card}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={s.label}>
                  {p.ship_name}
                  {p.order_type === 'bulk' ? ' · Bulk' : ''}
                </Text>
                <Text style={[s.label, { color: C.maroon }]}>{inr(p.subtotal)}</Text>
              </View>
              <Text style={s.muted}>
                {p.ship_city} {p.ship_pincode} · {boxes} box{boxes === 1 ? '' : 'es'}
              </Text>
              <Text style={s.small}>
                {SUB_STATUS[p.status] ?? p.status}
                {p.lr_number ? ` · LR ${p.lr_number}` : ''} · {new Date(p.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </Text>
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}
