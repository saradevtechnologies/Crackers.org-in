// Where someone lands after logging in. Pure, shared by client, server and middleware (tested in landing.test.ts).

/** Each role's home: admins and sellers have a dashboard, everyone else the shop. */
export function homeForRole(role: string | null | undefined) {
  return role === 'admin' ? '/admin' : role === 'seller' ? '/seller' : '/';
}

/**
 * Admins and sellers always land in their own dashboard. If they were heading to a page inside it
 * (a WhatsApp link to one order, say) they go to that page. Customers go back to where they were.
 * `next` must already have been through safeNext().
 */
export function landingFor(role: string | null | undefined, next: string | null | undefined) {
  const home = homeForRole(role);
  if (!next) return home;
  if (home === '/') return next;
  return new RegExp(`^${home}(?:[/?#]|$)`).test(next) ? next : home;
}
