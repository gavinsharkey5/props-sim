"use client";
import { useEffect } from "react";
import { create } from "zustand";
import type { Injury } from "@/lib/injury";
import type { Sport } from "@/lib/types";

export interface NewsItem {
  id: string; name: string; pos: string; team: string; status: string; text: string; long?: string; date: string;
  headshot?: string; espnId?: string; injury?: string; back?: string; logo?: string; skill?: boolean; prop?: boolean; starter?: boolean;
}
interface NewsState { items: Partial<Record<Sport, NewsItem[]>>; injuries: Partial<Record<Sport, Record<string, Injury>>> }

export const useNews = create<NewsState>()(() => ({ items: {}, injuries: {} }));

/** Loads a sport's injury news now and every 5 minutes. Used once, by the injury bar, which is on every page. */
export function useNewsPolling(sport: Sport) {
  useEffect(() => {
    const load = () => fetch(`/api/news/${sport}`).then((r) => r.json()).then((d) => {
      if (d.error) return; // keep what we have
      useNews.setState((s) => ({ items: { ...s.items, [sport]: d.items ?? [] }, injuries: { ...s.injuries, [sport]: d.injuries ?? {} } }));
    }).catch(() => {});
    void load();
    const t = setInterval(load, 5 * 60_000);
    return () => clearInterval(t);
  }, [sport]);
}
