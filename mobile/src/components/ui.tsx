import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C } from '@/lib/theme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  return (
    <SafeAreaView style={s.screen} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[s.pad, { flex: 1 }]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Title({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <View style={{ gap: 4, marginBottom: 8 }}>
      <Text style={s.title}>{children}</Text>
      {sub ? <Text style={s.muted}>{sub}</Text> : null}
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={s.card}>{children}</View>;
}

export function Button({
  title,
  onPress,
  busy,
  variant = 'primary',
  disabled,
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  variant?: 'primary' | 'ghost';
  disabled?: boolean;
}) {
  const off = busy || disabled;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [s.btn, variant === 'ghost' ? s.btnGhost : s.btnPrimary, (pressed || off) && { opacity: 0.7 }]}
    >
      {busy ? (
        <ActivityIndicator color={variant === 'ghost' ? C.maroon : C.white} />
      ) : (
        <Text style={[s.btnText, variant === 'ghost' && { color: C.maroon }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor="#A89B88" style={s.input} {...props} />
      {hint ? <Text style={s.small}>{hint}</Text> : null}
    </View>
  );
}

export function Note({ msg, tone = 'error' }: { msg: string | null | undefined; tone?: 'error' | 'ok' }) {
  if (!msg) return null;
  return (
    <View style={[s.note, tone === 'ok' ? { backgroundColor: C.leafLight } : { backgroundColor: C.maroonLight }]}>
      <Text style={{ color: tone === 'ok' ? C.leaf : C.maroon }}>{msg}</Text>
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.cream }}>
      <ActivityIndicator color={C.maroon} size="large" />
    </View>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.cream },
  pad: { padding: 20, gap: 14 },
  title: { fontSize: 24, fontWeight: '700', color: C.navy },
  muted: { color: C.muted, fontSize: 14 },
  small: { color: C.muted, fontSize: 12 },
  label: { fontSize: 14, fontWeight: '600', color: C.text },
  input: { borderWidth: 1, borderColor: C.line, backgroundColor: C.white, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, borderRadius: 16, padding: 16, gap: 8 },
  btn: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnPrimary: { backgroundColor: C.maroon },
  btnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.line },
  btnText: { color: C.white, fontSize: 16, fontWeight: '600' },
  note: { borderRadius: 12, padding: 12 },
});
