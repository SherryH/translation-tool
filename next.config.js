/** @type {import('next').NextConfig} */
const nextConfig = {
  // Enable experimental features for better performance
  experimental: {
    // Server components by default
    serverComponentsExternalPackages: ['prisma', 'pdf-parse'],
  },
  
  // TypeScript configuration
  typescript: {
    // Enable strict type checking
    tsconfigPath: './tsconfig.json',
  },
  
  // Build optimization
  compiler: {
    // Remove console.log in production
    removeConsole: process.env.NODE_ENV === 'production' ? {
      exclude: ['error', 'warn']
    } : false,
  },
  
  // Performance optimizations
  poweredByHeader: false,
  
  // Security headers
  async headers() {
    return [
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
        ],
      },
    ];
  },
  
  // API routes configuration
  async rewrites() {
    return [
      {
        source: '/api/translate/:path*',
        destination: '/api/translation/:path*',
      },
    ];
  },
  
  // File upload limits
  env: {
    MAX_FILE_SIZE: '50MB',
    MAX_PAGES_PER_DOCUMENT: '50',
  },
};

module.exports = nextConfig;