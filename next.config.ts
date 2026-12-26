import type { NextConfig } from "next";

/** The old Vercel address sends everyone to the real domain (the scheduled paper run keeps working there). */
const OLD_HOST = [{ type: "host" as const, value: "props-sim.vercel.app" }];
const SITE = "https://www.betpropsright.com";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/", has: OLD_HOST, destination: `${SITE}/`, permanent: true },
      { source: "/:path((?!api/paper/run$).+)", has: OLD_HOST, destination: `${SITE}/:path`, permanent: true },
      // pages merged into others (Dec 2026)
      { source: "/edges", destination: "/", permanent: false },
      { source: "/markets", destination: "/odds", permanent: false },
    ];
  },
};

export default nextConfig;
