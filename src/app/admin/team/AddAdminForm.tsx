'use client';

import { useState, useTransition } from 'react';
import { ErrorNote, OkNote } from '@/components/ui';
import { addAdmin } from './actions';

export function AddAdminForm() {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [level, setLevel] = useState<'staff' | 'owner'>('staff');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          setOk(null);
          const r = await addAdmin(id, level, name);
          if (r.error) return setError(r.error);
          setOk(r.invited ? 'Added. They got an email to set a password, then log in at /login/email.' : 'Added. They can log in now.');
          setId('');
          setName('');
        });
      }}
      className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4"
    >
      <p className="font-semibold">Add an admin</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <input className="input" placeholder="Email or 10-digit mobile" value={id} onChange={(e) => setId(e.target.value)} aria-label="Email or mobile" required />
        <input className="input" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
        <select className="input" value={level} onChange={(e) => setLevel(e.target.value as 'staff' | 'owner')} aria-label="Access">
          <option value="staff">Staff</option>
          <option value="owner">Owner</option>
        </select>
      </div>
      <ErrorNote msg={error} />
      <OkNote msg={ok} />
      <button className="btn-primary w-fit" disabled={pending}>
        {pending ? 'Adding…' : 'Add admin'}
      </button>
    </form>
  );
}
