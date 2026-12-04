/** Only allow same-site paths as a post-login redirect ("/orders", not "//evil.com" or "https://…"). */
export function safeNext(next: string | null | undefined, fallback = '/') {
  const n = (next || '').trim();
  // Browsers drop tabs/newlines and read "\\" as "/", so "/\t/evil.com" would leave the site.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\\]/.test(n)) return fallback;
  return n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') ? n : fallback;
}
