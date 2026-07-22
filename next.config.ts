import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  eslint: {
    // No ESLint config is scaffolded in this project yet — skip linting
    // during `next build` so CI/Vercel builds don't fail on that step.
    // Remove this once you add your own .eslintrc.
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
