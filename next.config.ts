import type { NextConfig } from "next";

/** The old Vercel address sends everyone to the real domain (the scheduled paper run keeps working there). */
const OLD_HOST = [{ type: "host" as const, value: "props-sim.vercel.app" }];
const SITE = "https://www.buildmybetslip.com";
/** The site's first name. Its pages go through /move, which brings saved settings along (src/lib/siteMove.ts). Its API keeps answering, for tabs still open. */
const FIRST_HOST = [{ type: "host" as const, value: "(?:www\\.)?betpropsright\\.com" }];

/** Without the www, a browser would keep a second sign-in and second settings. */
const BARE_HOST = [{ type: "host" as const, value: "buildmybetslip\\.com" }];

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/", has: FIRST_HOST, destination: "/move?to=/", permanent: false },
      { source: "/:path((?!api/|_next/|move$|icon|apple-icon|favicon).+)", has: FIRST_HOST, destination: "/move?to=/:path", permanent: false },
      { source: "/:path*", has: BARE_HOST, destination: `${SITE}/:path*`, permanent: false },
      { source: "/", has: OLD_HOST, destination: `${SITE}/`, permanent: true },
      { source: "/:path((?!api/paper/run$).+)", has: OLD_HOST, destination: `${SITE}/:path`, permanent: true },
      // pages merged into others (Dec 2026)
      { source: "/edges", destination: "/", permanent: false },
      { source: "/markets", destination: "/odds", permanent: false },
    ];
  },
};

export default nextConfig;
