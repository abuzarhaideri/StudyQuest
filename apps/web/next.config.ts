import type { NextConfig } from 'next';

/**
 * StudyQuest web app configuration.
 *
 * Cloudflare hosting note (structure steering §12):
 * The deployment route is @opennextjs/cloudflare (OpenNext adapter for
 * Cloudflare Workers), which targets the standard Next.js server build.
 * To stay compatible with that adapter, this config avoids features it
 * does not support (e.g. `output: "standalone"` is NOT used; the adapter
 * consumes the default `.next` build output). The full deploy pipeline is
 * set up in a later task; nothing here creates Cloudflare resources.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
};

export default nextConfig;
