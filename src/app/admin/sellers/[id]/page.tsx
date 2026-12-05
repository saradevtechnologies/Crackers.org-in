import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { SUB_STATUS, dateTime, inr } from '@/lib/format';
import type { Payout, Seller, SubOrder } from '@/lib/types';
import { Badge, Card, PageTitle } from '@/components/ui';
import { getLateRules } from '@/lib/admin-data';
import { SellerReview } from '../SellerReview';
import { CommissionForm } from './CommissionForm';
import { LoginHelp } from './LoginHelp';
import { DeleteSeller } from './DeleteSeller';
import { PhoneForm } from '@/components/admin/PhoneForm';
import { setSellerPhone } from '../../actions';
import { PayoutRequestActions } from '../PayoutRequestActions';
import { accountText } from '@/lib/payout-account';
import type { PayoutAccountRequest } from '@/lib/types';
import { createAdminClient } from '@/lib/supabase/admin';
import { LiveRefresh } from '@/components/LiveRefresh';

export const metadata = { title: 'Seller' };

export default async function SellerDetail({ params }: { params: { id: string } }) {
  const { supabase, isOwner } = await requireAdmin();
  const { data } = await supabase.from('sellers').select('*').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  const s = data as Seller;
  const rules = await getLateRules();

  const [{ data: subs }, products, { data: defaultCommission }, payouts, licence] = await Promise.all([
    supabase
      .from('sub_orders')
      .select('id, order_id, status, subtotal, created_at, dispatched_at, orders(order_no, confirmed_at)')
      .eq('seller_id', s.id)
      .order('created_at', { ascending: false })
      .limit(500),
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('seller_id', s.id).eq('active', true),
    supabase.from('app_settings').select('value').eq('key', 'commission_percent').maybeSingle(),
    isOwner ? supabase.from('payouts').select('*').eq('seller_id', s.id).order('created_at', { ascending: false }).limit(10) : Promise.resolve({ data: [] }),
    s.licence_path ? supabase.storage.from('licences').createSignedUrl(s.licence_path, 600) : Promise.resolve({ data: null }),
  ]);
  // Login state comes from Supabase Auth (service role, admin-only page).
  const { data: authUser } = await createAdminClient().auth.admin.getUserById(s.user_id);
  const login = authUser.user;
  const { data: pendingReq } = await supabase.from('payout_account_requests').select('*').eq('seller_id', s.id).eq('status', 'pending').maybeSingle();
  const req = pendingReq as PayoutAccountRequest | null;

  const rows = (subs ?? []) as unknown as (Pick<SubOrder, 'id' | 'order_id' | 'status' | 'subtotal' | 'created_at' | 'dispatched_at'> & {
    orders: { order_no: string; confirmed_at: string | null } | null;
  })[];

  const paid = rows.filter((r) => r.status !== 'awaiting_payment' && r.status !== 'cancelled');
  const sales = paid.reduce((t, r) => t + Number(r.subtotal), 0);
  const dispatchHours = paid
    .filter((r) => r.dispatched_at && r.orders?.confirmed_at)
    .map((r) => (new Date(r.dispatched_at!).getTime() - new Date(r.orders!.confirmed_at!).getTime()) / 3600_000);
  const avgDispatch = dispatchHours.length ? dispatchHours.reduce((a, b) => a + b, 0) / dispatchHours.length : null;
  const late = dispatchHours.filter((h) => h > rules.dispatchDays * 24).length;
  const cancelled = rows.filter((r) => r.status === 'cancelled').length;
  const today = new Date().toISOString().slice(0, 10);
  const expired = !!s.licence_expiry && s.licence_expiry < today;
  const { data: unverifiedIds } = s.email_verify_required ? await supabase.rpc('admin_unverified_seller_ids') : { data: [] };
  const emailUnverified = ((unverifiedIds ?? []) as string[]).map(String).includes(s.id);

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <LiveRefresh delay={1500} tables={[{ table: 'sellers', filter: `id=eq.${params.id}` }, { table: 'sub_orders', filter: `seller_id=eq.${params.id}` }, { table: 'payouts', filter: `seller_id=eq.${params.id}` }]} />
      <PageTitle
        title={s.company_name}
        sub={`Shop ${s.shop_id} · joined ${dateTime(s.created_at)}`}
        action={<Badge tone={s.status === 'approved' ? 'green' : s.status === 'pending' ? 'gold' : 'red'}>{s.status}</Badge>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Paid sales" value={inr(sales)} />
        <Stat label="Orders" value={`${paid.length}`} />
        <Stat label="Avg. time to dispatch" value={avgDispatch === null ? '—' : avgDispatch < 48 ? `${Math.round(avgDispatch)} h` : `${(avgDispatch / 24).toFixed(1)} d`} />
        <Stat label={`Late dispatches (>${rules.dispatchDays} d)`} value={`${late}`} warn={late > 0} />
      </div>

      <Card className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <p><span className="text-muted">GSTIN:</span> <span className="font-mono">{s.gst_number}</span></p>
        <div className="flex flex-wrap items-center gap-2"><p><span className="text-muted">Mobile:</span> {s.contact_phone}</p><PhoneForm save={setSellerPhone.bind(null, s.id)} current={s.contact_phone} /></div>
        <p><span className="text-muted">Email:</span> {s.email || '—'}</p>
        <p><span className="text-muted">Minimum order:</span> {inr(s.min_order)}</p>
        <p className="sm:col-span-2"><span className="text-muted">Address:</span> {s.address}</p>
        <p>
          <span className="text-muted">Licence:</span> {s.licence_number} · until{' '}
          <span className={expired ? 'font-medium text-maroon' : ''}>{s.licence_expiry ?? '—'}</span>
        </p>
        <p>
          {licence.data?.signedUrl ? (
            <a href={licence.data.signedUrl} target="_blank" rel="noreferrer">📄 View licence copy</a>
          ) : (
            <span className="text-muted">No licence copy</span>
          )}
        </p>
        <p><span className="text-muted">Live products:</span> <Link href={`/products?shop=${s.shop_id}`}>{products.count ?? 0}</Link></p>
        <p><span className="text-muted">Cancelled parts:</span> {cancelled}</p>
        <p className="sm:col-span-2">
          <span className="text-muted">Payout account:</span>{' '}
          {s.payout_account_number || s.upi_id ? accountText(s.payout_account_name, s.payout_account_number, s.payout_ifsc, s.upi_id) : 'Not added yet (seller requests it in Shop settings)'}
        </p>
        {req && (
          <div className="flex flex-col gap-2 rounded-xl border border-gold/50 bg-gold-light p-3 text-gold-text sm:col-span-2">
            <p>
              <strong>Change requested {dateTime(req.created_at)}:</strong> {accountText(req.account_name, req.account_number, req.ifsc, req.upi_id)}
            </p>
            <PayoutRequestActions
              id={req.id}
              shop={s.company_name}
              phone={s.contact_phone}
              account={accountText(req.account_name, req.account_number, req.ifsc, req.upi_id)}
              isOwner={isOwner}
            />
          </div>
        )}
      </Card>

      <Card className="flex flex-col gap-2">
        <p className="font-semibold">Login</p>
        <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          <p><span className="text-muted">Login email:</span> {login?.email || '—'}</p>
          <p><span className="text-muted">Login mobile:</span> {login?.phone ? `+${login.phone}` : '—'}</p>
          <p>
            <span className="text-muted">Last login:</span>{' '}
            {login?.last_sign_in_at ? dateTime(login.last_sign_in_at) : <span className="font-medium text-maroon">Never logged in</span>}
          </p>
          <p><span className="text-muted">Email confirmed:</span> {login?.email ? (login.email_confirmed_at ? 'Yes' : 'Not yet (confirms on first login)') : '—'}</p>
        </div>
        <p className="text-xs text-muted">Seller can't log in? Send a fresh code. They can type the code or tap the button, on any phone or computer.</p>
        <LoginHelp sellerId={s.id} email={login?.email ?? null} phone={s.contact_phone ?? null} />
      </Card>

      <Card>
        <p className="mb-2 font-semibold">Approval</p>
        <SellerReview id={s.id} status={s.status} name={s.company_name} expired={expired} emailUnverified={emailUnverified} />
      </Card>

      <Card className="flex flex-col gap-2">
        <p className="font-semibold">Commission</p>
        <p className="text-sm text-muted">
          Default for all shops: {Number(defaultCommission?.value ?? 0)}%. This shop: {s.commission_percent === null ? 'uses the default' : `${s.commission_percent}%`}.
          Changes apply to new orders only.
        </p>
        {isOwner ? <CommissionForm sellerId={s.id} current={s.commission_percent} /> : <p className="text-xs text-muted">Only an owner can change commission.</p>}
      </Card>

      {isOwner && (
        <Card>
          <p className="mb-2 font-semibold">Recent payouts</p>
          {(payouts.data as Payout[] | null)?.length ? (
            <ul className="flex flex-col gap-1 text-sm">
              {(payouts.data as Payout[]).map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <span>{p.payout_no} · {dateTime(p.created_at)}</span>
                  <span>
                    {inr(p.net)} <Badge tone={p.status === 'paid' ? 'green' : 'gold'}>{p.status}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No payouts yet.</p>
          )}
        </Card>
      )}

      <Card>
        <p className="mb-2 font-semibold">Recent orders</p>
        <ul className="flex flex-col divide-y divide-line text-sm">
          {rows.slice(0, 20).map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 py-2">
              <Link href={`/admin/orders/${r.order_id}`}>{r.orders?.order_no}</Link>
              <span className="text-muted">{dateTime(r.created_at)}</span>
              <span>{inr(r.subtotal)}</span>
              <Badge tone={SUB_STATUS[r.status].tone}>{SUB_STATUS[r.status].label}</Badge>
            </li>
          ))}
          {!rows.length && <li className="py-2 text-muted">No orders yet.</li>}
        </ul>
      </Card>
      {isOwner && <DeleteSeller sellerId={s.id} shopId={s.shop_id} company={s.company_name} hasOrders={rows.length > 0} />}
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className={`text-xl font-semibold ${warn ? 'text-maroon' : ''}`}>{value}</p>
    </div>
  );
}
