/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: process.cwd(),
  // Oude routes (master prompt §7): één inventaris, één detailpagina per apparaat, Topologie zelfstandig.
  // Querystrings gaan automatisch mee.
  async redirects() {
    return [
      { source: "/components", destination: "/infrastructure/environment", permanent: true },
      { source: "/components/:id", destination: "/infrastructure/environment/:id", permanent: true },
      { source: "/hardware", destination: "/infrastructure/environment?hardware=1", permanent: true },
      { source: "/hardware/:id", destination: "/infrastructure/environment/:id/hardware", permanent: true },
      { source: "/infrastructure/hardware", destination: "/infrastructure/environment?hardware=1", permanent: true },
      { source: "/infrastructure/hardware/:id", destination: "/infrastructure/environment/:id/hardware", permanent: true },
      { source: "/infrastructure/topology", destination: "/topology", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        // Content-Security-Policy wordt per verzoek met een nonce gezet in middleware.ts (src/lib/csp.ts).
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-Frame-Options", value: "DENY" },
          // Online alleen https (ADR 0024). Browsers negeren deze header over http, dus lokaal verandert er niets.
          // Bewust zonder includeSubDomains en preload: andere subdomeinen van het domein blijven buiten schot.
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
        ],
      },
    ];
  },
};

export default nextConfig;
