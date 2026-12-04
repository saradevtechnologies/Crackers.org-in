import { dateTime } from '@/lib/format';
import { whatsappMode } from '@/lib/whatsapp';
import { getWhatsappHealth } from '@/lib/whatsapp-health';
import type { CheckState } from '@/lib/whatsapp-core';
import { Panel, Pill, type Tone } from '@/components/admin/kit';
import { ActionButton } from '@/components/ActionButton';
import { checkWhatsapp } from './actions';
import { WhatsappTest } from './WhatsappTest';

const TONE: Record<CheckState, Tone> = { ok: 'good', warn: 'warn', bad: 'bad', info: 'info' };
const WORD: Record<CheckState, string> = { ok: 'OK', warn: 'Check', bad: 'Problem', info: 'Note' };

/** Is WhatsApp working? Every check with its result, plus a real test message. */
export async function StatusPanel() {
  const health = await getWhatsappHealth();
  const manual = whatsappMode() === 'manual';
  const ok = health?.checked_at ? health.ok : null;
  return (
    <div className="mb-5">
      <Panel
        title="Is WhatsApp working?"
        action={
          <Pill tone={ok === true ? 'good' : ok === false ? 'bad' : 'neutral'}>{ok === true ? (manual ? 'Working (manual)' : 'Working') : ok === false ? 'Not working' : 'Not checked'}</Pill>
        }
      >
        {health?.checked_at && (
          <ul className="mb-4 flex flex-col divide-y divide-[#F0E9DC] text-sm">
            {health.checks.map((c) => (
              <li key={c.key} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{c.label}</span>
                  <span className="block break-words text-muted">{c.detail}</span>
                </span>
                <Pill tone={TONE[c.state]}>{WORD[c.state]}</Pill>
              </li>
            ))}
          </ul>
        )}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <ActionButton action={checkWhatsapp} label="Check now" className="btn-primary" done="Checked" />
          <span className="text-xs text-muted">{health?.checked_at ? `Last checked ${dateTime(health.checked_at)}` : 'Not checked yet'} · no message is sent</span>
        </div>
        <WhatsappTest manual={manual} />
      </Panel>
    </div>
  );
}
