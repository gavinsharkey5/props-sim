import type { NextConfig } from "next";

/** The old Vercel address sends everyone to the real domain (the scheduled paper run keeps working there). */
const OLD_HOST = [{ type: "host" as const, value: "props-sim.vercel.app" }];
const SITE = "https://www.betpropsright.com";
/** buildmybetslip.com is a short link to Build a Parlay. Temporary, so the name can become its own site later. */
const SLIP_HOST = [{ type: "host" as const, value: "(?:www\\.)?buildmybetslip\\.com" }];

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/:path*", has: SLIP_HOST, destination: `${SITE}/parlays`, permanent: false },
      { source: "/", has: OLD_HOST, destination: `${SITE}/`, permanent: true },
      { source: "/:path((?!api/paper/run$).+)", has: OLD_HOST, destination: `${SITE}/:path`, permanent: true },
      // pages merged into others (Dec 2026)
      { source: "/edges", destination: "/", permanent: false },
      { source: "/markets", destination: "/odds", permanent: false },
    ];
  },
};

export default nextConfig;
