/** The business behind crackers.org.in. Shown in the footer, the contact page and as the default invoice issuer. */
export const BUSINESS = {
  name: 'CRACKERS.ORG.IN',
  addressLines: ['No. 2/532-A, Vinayakar Colony', 'Thavamuneeswarar Nagar, Naranapuram', 'Sivakasi - 626189, Tamil Nadu'],
  phones: ['9383999222', '9380300300'],
  email: 'sales@crackers.org.in',
} as const;

/** One-line address, e.g. for invoices. */
export const businessAddress = BUSINESS.addressLines.join(', ');

/** 93839 99222 */
export const showPhone = (p: string) => `${p.slice(0, 5)} ${p.slice(5)}`;

/** tel: link with the +91 prefix. */
export const telHref = (p: string) => `tel:+91${p}`;
