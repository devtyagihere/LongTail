import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@longtail/shared'],
  turbopack: { root },
  outputFileTracingRoot: root,
  poweredByHeader: false,
  devIndicators: false,
  // Stops `next dev` writing AGENTS.md files and upgrade notes into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Lets phones on your network use the dev server, e.g. DEV_ORIGINS=192.168.1.20
  allowedDevOrigins: (process.env.DEV_ORIGINS || '').split(',').filter(Boolean),
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
