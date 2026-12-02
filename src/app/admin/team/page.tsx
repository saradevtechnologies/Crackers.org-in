import { PageHeader } from '@/components/admin/kit';
import { requireOwner } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { Badge, } from '@/components/ui';
import { ActionButton } from '@/components/ActionButton';
import { maskPhone } from '@/lib/validate';
import { setAdminLevel, setAdminPhone } from './actions';
import { PhoneForm } from '@/components/admin/PhoneForm';
import { AddAdminForm } from './AddAdminForm';

export const metadata = { title: 'Admins' };

export default async function Team() {
  const { supabase, user } = await requireOwner();
  const { data } = await supabase.from('profiles').select('id, full_name, phone, admin_level, created_at').eq('role', 'admin').order('created_at');
  const admins = data ?? [];
  // Login emails live in auth.users; read them with the service role (owner-only page).
  const svc = createAdminClient();
  const emails = new Map(
    await Promise.all(admins.map(async (a) => [a.id, (await svc.auth.admin.getUserById(a.id)).data.user?.email ?? null] as const)),
  );

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader icon="shield"
        title="Admins"
        sub="Every admin needs a mobile: resetting an admin password needs a code sent to it. Owners can do everything. Staff handle payments, orders, tracking, refunds and approvals, but not settings, payouts, admins or exports."
      />
      <AddAdminForm />
      <div className="flex flex-col divide-y divide-[#F0E9DC] overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
        {admins.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <div>
              <p className="font-semibold">
                {a.full_name ?? 'No name'} {a.id === user.id && <span className="font-normal text-muted">(you)</span>}
              </p>
              <p className="text-muted">
                {emails.get(a.id) ?? 'no email'} · {a.phone ? maskPhone(a.phone) : <span className="font-medium text-maroon">no mobile: can&apos;t reset password</span>}
              </p>
              <div className="mt-1">
                <PhoneForm
                  save={setAdminPhone.bind(null, a.id)}
                  current={a.phone}
                  label={a.phone ? 'Change mobile' : 'Add mobile'}
                  effect="Password-reset codes for this admin go to this number, and it becomes their mobile login."
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={a.admin_level === 'owner' ? 'gold' : 'blue'}>{a.admin_level === 'owner' ? 'Owner' : 'Staff'}</Badge>
              {a.admin_level === 'owner' ? (
                <ActionButton action={setAdminLevel.bind(null, a.id, 'staff')} label="Make staff" className="btn-ghost min-h-[40px]" confirm={`Make ${a.full_name ?? 'this admin'} staff?`} />
              ) : (
                <ActionButton action={setAdminLevel.bind(null, a.id, 'owner')} label="Make owner" className="btn-ghost min-h-[40px]" confirm={`Give ${a.full_name ?? 'this admin'} full owner access?`} />
              )}
              {a.id !== user.id && (
                <ActionButton action={setAdminLevel.bind(null, a.id, null)} label="Remove" className="btn-ghost min-h-[40px] text-maroon" confirm={`Remove admin access for ${a.full_name ?? 'this admin'}?`} />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
