import { createContext, useContext } from 'react';

export interface MySeller {
  id: string;
  shop_id: string;
  company_name: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
}

export const SellerCtx = createContext<MySeller | null>(null);

/** The signed-in seller's shop (set by the seller layout). */
export function useSeller() {
  const v = useContext(SellerCtx);
  if (!v) throw new Error('useSeller outside the seller area');
  return v;
}
