import { imageHosts } from './image-hosts.config.mjs';
import fs from 'fs';
import path from 'path';

// The image cache directory must exist before the dev server handles an image
// request; if it is missing the statfs call in the image optimizer crashes with
// an unhandled ENOENT and can take the whole preview down.
const imageCacheDir = path.join(process.cwd(), process.env.DIST_DIR || '.next', 'cache', 'images');
try {
  fs.mkdirSync(imageCacheDir, { recursive: true });
} catch {
  // best effort — never block startup on cache creation
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  productionBrowserSourceMaps: true,
  distDir: process.env.DIST_DIR || '.next',

  typescript: {
    ignoreBuildErrors: true,
  },

  eslint: {
    ignoreDuringBuilds: true,
  },

  images: {
    remotePatterns: imageHosts,
    minimumCacheTTL: 60,
    qualities: [75, 85, 100],
  }
};
export default nextConfig;