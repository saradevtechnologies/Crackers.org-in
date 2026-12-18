import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Field, Note, Screen, Title, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';
import { EMAIL_RE, MOBILE_RE, OTP_RE, tenDigits } from '@/lib/validate';

type Mode = 'mobile' | 'email';
const RESEND_SEC = 30;

/**
 * One login screen for customers and sellers.
 *  - Mobile number + SMS code: customers, and sellers whose shop has a mobile login.
 *  - Email + password: sellers (the website's 5-wrong-tries lock applies, via /api/mobile/password-login).
 * After login the start screen sends each person to their own home.
 */
export default function Login() {
  const { reloadMe } = useAuth();
  const [mode, setMode] = useState<Mode>('mobile');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Mobile
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [wait, setWait] = useState(0);

  // Email
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const digits = tenDigits(mobile);
  const phone = `+91${digits}`;

  const done = async () => {
    await reloadMe();
    router.replace('/');
  };

  const sendCode = async () => {
    setError(null);
    setInfo(null);
    if (!MOBILE_RE.test(digits)) return setError('Enter a 10-digit Indian mobile number.');
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithOtp({ phone });
    setBusy(false);
    if (e) return setError(e.status === 429 ? 'Too many codes. Please wait a few minutes.' : "Couldn't send the code. Try again.");
    setCode('');
    setStep('code');
    setWait(RESEND_SEC);
    setInfo(`We sent a 6-digit code to ${phone}.`);
  };

  const verify = async (token: string) => {
    if (!OTP_RE.test(token) || busy) return;
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.verifyOtp({ phone, token, type: 'sms' });
    setBusy(false);
    if (e) {
      setCode('');
      return setError(e.status === 429 ? 'Too many tries. Please wait a few minutes.' : 'Wrong or expired code. Try again or ask for a new code.');
    }
    await done();
  };

  const emailLogin = async () => {
    setError(null);
    if (!EMAIL_RE.test(email.trim()) || !password) return setError('Enter your email and password.');
    setBusy(true);
    const r = await api<{ ok?: true; error?: string; access_token?: string; refresh_token?: string }>('/api/mobile/password-login', {
      email: email.trim(),
      password,
    });
    if (!r.data.ok || !r.data.access_token || !r.data.refresh_token) {
      setBusy(false);
      return setError(r.data.error || "Couldn't log in. Try again.");
    }
    const { error: e } = await supabase.auth.setSession({ access_token: r.data.access_token, refresh_token: r.data.refresh_token });
    setBusy(false);
    if (e) return setError("Couldn't log in. Try again.");
    setPassword('');
    await done();
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: 24, marginBottom: 8 }}>
        <Text style={{ fontSize: 40 }}>🎆</Text>
        <Text style={[s.title, { color: C.maroon }]}>crackers.org.in</Text>
      </View>

      <View style={{ flexDirection: 'row', backgroundColor: C.white, borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 4 }}>
        {(
          [
            ['mobile', 'Mobile number'],
            ['email', 'Seller: email'],
          ] as const
        ).map(([m, label]) => (
          <Pressable
            key={m}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === m }}
            onPress={() => {
              setMode(m);
              setError(null);
              setInfo(null);
            }}
            style={{ flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: 'center', backgroundColor: mode === m ? C.maroon : 'transparent' }}
          >
            <Text style={{ fontWeight: '600', color: mode === m ? C.white : C.text }}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {mode === 'mobile' && step === 'phone' && (
        <>
          <Title sub="Customers and sellers with a mobile login. We'll send a code by SMS.">Log in</Title>
          <Field label="Mobile number" value={mobile} onChangeText={setMobile} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="98765 43210" maxLength={14} />
          <Button title="Send code" onPress={sendCode} busy={busy} />
        </>
      )}

      {mode === 'mobile' && step === 'code' && (
        <>
          <Title sub={`Sent to ${phone}`}>Enter the code</Title>
          <Field
            label="6-digit code"
            value={code}
            onChangeText={(v) => {
              const d = v.replace(/\D/g, '').slice(0, 6);
              setCode(d);
              if (d.length === 6) verify(d);
            }}
            keyboardType="number-pad"
            autoComplete="sms-otp"
            textContentType="oneTimeCode"
            maxLength={6}
            autoFocus
          />
          <Button title="Log in" onPress={() => verify(code)} busy={busy} />
          <Button title={wait > 0 ? `Send again in ${wait}s` : 'Send code again'} variant="ghost" onPress={sendCode} disabled={wait > 0 || busy} />
          <Button
            title="Change number"
            variant="ghost"
            onPress={() => {
              setStep('phone');
              setInfo(null);
              setError(null);
            }}
          />
        </>
      )}

      {mode === 'email' && (
        <>
          <Title sub="For sellers who log in with email and password.">Seller login</Title>
          <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="username" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={emailLogin} />
          <Button title="Log in" onPress={emailLogin} busy={busy} />
          <Text style={s.small}>Forgot your password? Reset it on crackers.org.in/login, then log in here.</Text>
        </>
      )}

      <Note msg={info} tone="ok" />
      <Note msg={error} />
    </Screen>
  );
}
