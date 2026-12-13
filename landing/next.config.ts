import type { NextConfig } from "next";


const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  output: 'standalone',
  redirects() {
    return [{
      source: '/reminders',
      destination: 'https://mlkino.com/panel/reminders',
      permanent: true,
    }];
  },
  images: {
    unoptimized: true,
  },
};


export default nextConfig;
