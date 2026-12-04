'use server';

import { clientIp, limit } from '@/lib/rate-limit';
import { answerConsent } from '@/lib/referrals';

export async function answerReferral(token: string, agree: boolean): Promise<{ error?: string; ok?: boolean }> {
  const rl = await limit([{ key: `ref_answer:${clientIp()}`, max: 20, windowSec: 3600 }]);
  if (!rl.ok) return { error: 'Too many tries. Wait an hour.' };
  return answerConsent(String(token ?? ''), agree === true);
}
