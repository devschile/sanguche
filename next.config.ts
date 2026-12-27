import type { NextConfig } from 'next';

const PAGE_CACHE_CONTROL = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800';

const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@devschile/chucao'],
  async headers() {
    return [
      {
        source: '/',
        headers: [{ key: 'Cache-Control', value: PAGE_CACHE_CONTROL }],
      },
      {
        source: '/2027',
        headers: [{ key: 'Cache-Control', value: PAGE_CACHE_CONTROL }],
      },
      {
        source: '/2028',
        headers: [{ key: 'Cache-Control', value: PAGE_CACHE_CONTROL }],
      },
      {
        source: '/(.*)',
        headers: SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
