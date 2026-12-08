/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [{ protocol: 'https', hostname: '*.supabase.co' }],
  },
  experimental: {
    serverActions: { bodySizeLimit: '6mb' },
  },
  // App links for the parcel QR (/d/*): Apple needs JSON for a file with no extension.
  async headers() {
    return [{ source: '/.well-known/apple-app-site-association', headers: [{ key: 'Content-Type', value: 'application/json' }] }];
  },
};

export default nextConfig;
