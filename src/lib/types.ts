export type Role = 'customer' | 'seller' | 'admin';
export type SellerStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type AccountType = 'customer' | 'bulk';
export type AdminLevel = 'owner' | 'staff';
export type BulkStatus = 'pending' | 'approved' | 'rejected' | 'suspended' | 'renewal_pending';
export type OrderType = 'retail' | 'bulk';
export type PaymentMethod = 'upi' | 'bank_transfer';
export type OrderStatus =
  | 'payment_pending'
  | 'payment_submitted'
  | 'confirmed'
  | 'completed'
  | 'rejected'
  | 'cancelled';
export type SubOrderStatus = 'awaiting_payment' | 'confirmed' | 'packed' | 'dispatched' | 'delivered' | 'cancelled';

export interface Profile {
  id: string;
  role: Role;
  full_name: string | null;
  phone: string | null;
  account_type: AccountType;
  admin_level: AdminLevel | null;
  /** null = never asked. */
  whatsapp_opt_in?: boolean | null;
}

export interface Seller {
  id: string;
  /** Self-registered: must verify the email before an admin can approve (0015). */
  email_verify_required?: boolean;
  user_id: string;
  shop_id: string;
  company_name: string;
  gst_number: string;
  contact_phone: string;
  email: string;
  address: string;
  licence_number: string;
  licence_path: string | null;
  licence_expiry: string | null;
  upi_id: string | null;
  min_order: number;
  commission_percent: number | null;
  payout_account_name: string | null;
  payout_account_number: string | null;
  payout_ifsc: string | null;
  status: SellerStatus;
  admin_note: string | null;
  created_at: string;
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  name_ta: string | null;
  /** Hindi name (0013). */
  name_hi?: string | null;
  sort: number;
}

export interface Product {
  id: string;
  seller_id: string;
  shop_id: string;
  category_id: number | null;
  name: string;
  description: string | null;
  pack_info: string | null;
  mrp: number;
  price: number;
  is_green: boolean;
  image_url: string | null;
  /** Up to 3; the first is the main photo (image_url mirrors it). */
  image_urls?: string[];
  /** Pieces in one box/pack; price is per box. */
  pieces_per_box?: number | null;
  /** Short offer line, e.g. "Buy 10 boxes, get 1 free". */
  offer_text?: string | null;
  in_stock: boolean;
  active: boolean;
}

export interface Order {
  id: string;
  order_no: string;
  customer_id: string;
  ship_name: string;
  ship_phone: string;
  ship_address: string;
  ship_city: string;
  ship_state: string;
  ship_pincode: string;
  order_type: OrderType;
  payment_method: PaymentMethod;
  buyer_gstin: string | null;
  buyer_shop_name: string | null;
  total: number;
  status: OrderStatus;
  utr: string | null;
  proof_path: string | null;
  admin_note: string | null;
  created_at: string;
  payment_submitted_at: string | null;
  confirmed_at: string | null;
}

export interface SubOrder {
  id: string;
  order_id: string;
  seller_id: string;
  shop_id: string;
  subtotal: number;
  status: SubOrderStatus;
  ship_name: string;
  ship_city: string;
  ship_pincode: string;
  ship_phone_masked: string;
  commission_percent: number;
  packed_at: string | null;
  delivered_at: string | null;
  order_type: OrderType;
  buyer_gstin: string | null;
  buyer_shop_name: string | null;
  transport_name: string | null;
  lr_number: string | null;
  lr_photo_url: string | null;
  cancel_reason: string | null;
  created_at: string;
  dispatched_at: string | null;
  /** How it was confirmed (0020). otp / button: older orders only. */
  delivered_via: DeliveredVia | null;
  /** Who confirmed it (customer or admin); null for auto-confirm. */
  delivered_by: string | null;
  issue_status: 'none' | 'open' | 'resolved';
  issue_type: IssueType | null;
  issue_note: string | null;
  issue_photo_url: string | null;
  issue_reported_at: string | null;
  issue_resolution: string | null;
  reminder_sent_at: string | null;
  reminder_count: number;
}

export type DeliveredVia = 'qr' | 'code' | 'reply' | 'support' | 'auto' | 'otp' | 'button';
export type IssueType = 'not_received' | 'damaged' | 'missing_items' | 'wrong_items' | 'other' | 'reported_by_reply';

export interface OrderItem {
  id: number;
  sub_order_id: string;
  product_id: string | null;
  name: string;
  price: number;
  qty: number;
}

export interface BulkApplication {
  id: string;
  application_no: string;
  shop_name: string;
  owner_name: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstin: string;
  licence_number: string;
  licence_expiry: string;
  document_paths: string[];
  status: BulkStatus;
  admin_note: string | null;
  user_id: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Invoice {
  id: string;
  sub_order_id: string;
  order_id: string;
  seller_id: string;
  invoice_no: string;
  issued_at: string;
  shop_id: string | null;
  /** Issued by crackers.org.in (details from Admin → Settings → Invoice details). */
  issuer_name: string;
  issuer_gstin: string | null;
  issuer_address: string;
  buyer_name: string;
  buyer_address: string;
  buyer_gstin: string | null;
  items: { name: string; qty: number; price: number }[];
  total: number;
}

export interface PayoutAccountRequest {
  id: string;
  seller_id: string;
  account_name: string | null;
  account_number: string | null;
  ifsc: string | null;
  upi_id: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  created_at: string;
  decided_at: string | null;
  note: string | null;
}

export interface Payout {
  id: string;
  payout_no: string;
  seller_id: string;
  period_end: string;
  gross: number;
  commission: number;
  net: number;
  status: 'pending' | 'paid';
  utr: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface Refund {
  id: string;
  sub_order_id: string;
  order_id: string;
  amount: number;
  reason: string | null;
  status: 'pending' | 'refunded';
  reference: string | null;
  refunded_at: string | null;
  created_at: string;
}
