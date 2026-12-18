import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Field, Note, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

/** First login of a new customer: ask for a name once (same as the website). */
export default function Name() {
  const { me, reloadMe } = useAuth();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const n = name.trim();
    if (n.length < 2) return setError('Please enter your name.');
    if (!me) return router.replace('/login');
    setBusy(true);
    const { error: e } = await supabase.from('profiles').update({ full_name: n }).eq('id', me.id);
    setBusy(false);
    if (e) return setError('Something went wrong. Try again.');
    await reloadMe();
    router.replace('/');
  };

  return (
    <Screen>
      <Title sub="So shops know who the parcel is for.">{"What's your name?"}</Title>
      <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" autoFocus onSubmitEditing={save} />
      <Button title="Continue" onPress={save} busy={busy} />
      <Note msg={error} />
    </Screen>
  );
}
