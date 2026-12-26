import type { NextConfig } from 'next';

/**
 * Every page is static, so the build is exported to `out/` as plain files. Cloudflare
 * serves those free of charge and without running any code. Response headers come from
 * public/_headers.
 */
const nextConfig: NextConfig = {
  output: 'export',
  reactStrictMode: true,
  // The dev badge sits on top of the phone navigation bar.
  devIndicators: false,
};

export default nextConfig;
