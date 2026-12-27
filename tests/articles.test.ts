import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseRss, pickArticle, type Article } from "../src/lib/data/articles";

const now = Date.parse("2026-12-27T05:00:00Z");
const a = (title: string, source: string, hoursAgo = 2): Article => ({ title, source, url: `https://x.com/${encodeURIComponent(title)}`, at: now - hoursAgo * 3600e3 });

describe("injury articles", () => {
  it("reads Google and Bing feeds", () => {
    const g = parseRss(`<rss><item><title>Pistons' John Collins exits &amp; won't return - ESPN</title><link>https://news.google.com/rss/articles/abc?oc=5</link><pubDate>Sun, 27 Dec 2026 02:05:00 GMT</pubDate><source url="https://www.espn.com">ESPN</source></item></rss>`);
    expect(g).toEqual([{ title: "Pistons' John Collins exits & won't return", source: "ESPN", url: "https://news.google.com/rss/articles/abc?oc=5", at: Date.parse("2026-12-27T02:05:00Z") }]);
    const b = parseRss(`<item><title>T</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fwww.espn.com%2fnba%2fstory&amp;c=1</link><pubDate>Sun, 27 Dec 2026 02:05:00 GMT</pubDate></item>`);
    expect(b[0]).toMatchObject({ url: "https://www.espn.com/nba/story", source: "espn.com" });
    expect(parseRss(`<item><title>T</title><link>javascript:alert(1)</link><pubDate>Sun, 27 Dec 2026 02:05:00 GMT</pubDate></item>`)).toEqual([]);
  });
  it("prefers a real story over a fantasy note, a start/sit page and an unknown site", () => {
    const story = a("John Collins injury update: Pistons F exits with ankle injury vs Bulls", "Detroit Free Press", 4);
    expect(pickArticle([a("John Collins Injury: Won't return Saturday", "RotoWire"), a("John Collins or Paul Reed: Who Should I Start?", "Yahoo Sports"), a("John Collins injury news", "peradaban.id"), story], "John Collins", now)).toBe(story);
  });
  it("matches names with suffixes and accents, and falls back to a team report", () => {
    const kpj = a("Kevin Porter Jr. Injury Makes Depth Even Thinner for Magic", "Sports Illustrated");
    expect(pickArticle([kpj], "Kevin Porter Jr.", now)).toBe(kpj);
    const luka = a("Luka Doncic ruled out", "ESPN");
    expect(pickArticle([luka], "Luka Dončić", now)).toBe(luka);
    const team = a("Vikings Week 16 inactives: Who's in, who's out?", "Yahoo Sports");
    expect(pickArticle([team], "Max Brosmer", now)).toBe(team);
  });
  it("finds nothing in old or unrelated stories", () => {
    expect(pickArticle([a("Max Brosmer ruled out", "ESPN", 24 * 9), a("Vikings name new CEO", "ESPN")], "Max Brosmer", now)).toBeNull();
  });
});
