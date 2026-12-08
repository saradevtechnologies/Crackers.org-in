import { useEffect, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Note, Title, s } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { C, inr } from '@/lib/theme';

interface P {
  id: string;
  name: string;
  price: number;
  mrp: number;
  pack_info: string | null;
  in_stock: boolean;
}

/** First version: the live product list. Product page, cart and checkout come next. */
export default function Shop() {
  const [items, setItems] = useState<P[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    setRefreshing(true);
    const { data, error: e } = await supabase
      .from('products')
      .select('id, name, price, mrp, pack_info, in_stock')
      .eq('active', true)
      .order('name')
      .limit(100);
    setRefreshing(false);
    setError(e ? "Couldn't load products. Pull down to try again." : null);
    setItems((data as P[] | null) ?? []);
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <SafeAreaView style={s.screen} edges={['top', 'left', 'right']}>
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        contentContainerStyle={s.pad}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={C.maroon} />}
        ListHeaderComponent={
          <View style={{ gap: 10 }}>
            <Title sub="Prices are per box.">Shop</Title>
            <Note msg={error} />
          </View>
        }
        renderItem={({ item: p }) => (
          <View style={[s.card, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.label}>{p.name}</Text>
              {p.pack_info ? <Text style={s.small}>{p.pack_info}</Text> : null}
              {!p.in_stock ? <Text style={[s.small, { color: C.maroon }]}>Out of stock</Text> : null}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[s.label, { color: C.maroon }]}>{inr(p.price)}</Text>
              {p.mrp > p.price ? <Text style={[s.small, { textDecorationLine: 'line-through' }]}>{inr(p.mrp)}</Text> : null}
            </View>
          </View>
        )}
      />
    </SafeAreaView>
  );
}
