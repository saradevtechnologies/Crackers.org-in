import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import QRCode from 'qrcode';
import { deliveryToken, tokenHash } from '@/lib/delivery-core';
import { siteUrl } from '@/lib/bulk';

/** QR_TOKEN_SECRET (32+ characters). Development falls back to a fixed value so labels can be tried locally. */
function secret() {
  const s = process.env.QR_TOKEN_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('Set QR_TOKEN_SECRET (32+ random characters).');
  return 'dev-only-qr-secret-not-for-production-use';
}

export interface LabelData {
  sub_order_id: string;
  order_no: string;
  shop_id: string;
  box_count: number;
  handover_code: string;
  token_version: number;
  registered: boolean;
  status: string;
  ship_name: string;
  ship_city: string;
  ship_pincode: string;
  ship_phone_masked: string;
}

/**
 * Label data for the seller's own part (RLS + my_seller_id in the database), with the QR link.
 * Registers the token hash the first time (and checks it on reprints). boxCount null = just read.
 */
export async function sellerLabel(supabase: SupabaseClient, subOrderId: string, boxCount: number | null) {
  const { data, error } = await supabase.rpc('seller_label', { p_sub_id: subOrderId, p_box_count: boxCount });
  if (error) return { error: error.message } as const;
  const label = data as LabelData;
  const token = deliveryToken(secret(), label.sub_order_id, label.token_version);
  const reg = await supabase.rpc('seller_label_register', {
    p_sub_id: label.sub_order_id,
    p_version: label.token_version,
    p_token_hash: tokenHash(token),
    p_hint: token.slice(0, 6),
  });
  if (reg.error) return { error: reg.error.message } as const;
  const url = `${siteUrl()}/d/${token}`;
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  return { label, url, svg } as const;
}
