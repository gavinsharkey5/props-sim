"use client";
import { useEffect } from "react";
import { NEW_SITE, destination, isOldHost, pack, unpack } from "@/lib/siteMove";

/** On the old address: send saved settings along. On the new one: keep them, then open the page that was asked for. */
export default function Move() {
  useEffect(() => {
    const to = destination(location.search);
    if (isOldHost(location.hostname)) {
      let data = "";
      try { data = pack(localStorage); } catch { /* storage blocked */ }
      location.replace(`${NEW_SITE}/move?to=${encodeURIComponent(to)}${data && `#${data}`}`);
      return;
    }
    const data = location.hash.slice(1);
    history.replaceState(null, "", "/move");
    try { unpack(data, document.referrer, localStorage); } catch { /* storage blocked */ }
    location.replace(to);
  }, []);
  return <div className="p-8 text-muted">Opening BuildMyBetslip…</div>;
}
