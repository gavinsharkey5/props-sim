type P = { className?: string; filled?: boolean };
const base = (d: React.ReactNode, { className = "h-4 w-4", filled }: P = {}) => (
  <svg viewBox="0 0 24 24" className={className} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
export const IStar = (p: P) => base(<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" />, p);
export const IBookmark = (p: P) => base(<path d="M6 3h12v18l-6-4-6 4z" />, p);
export const ISearch = (p: P) => base(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>, p);
export const IGrid = (p: P) => base(<><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" /></>, p);
export const IList = (p: P) => base(<><rect x="3" y="4" width="18" height="5" rx="1.5" /><rect x="3" y="11" width="18" height="5" rx="1.5" /><path d="M3 20h18" /></>, p);
export const IInfo = (p: P) => base(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.8v.1" /></>, p);
export const IFilter = (p: P) => base(<path d="M3 5h18l-7 8v6l-4 2v-8z" />, p);
export const IChevron = (p: P) => base(<path d="m9 6 6 6-6 6" />, p);
export const IChevronDown = (p: P) => base(<path d="m6 9 6 6 6-6" />, p);
export const ICollapse = (p: P) => base(<path d="m15 6-6 6 6 6M21 4v16" />, p);
export const IChart = (p: P) => base(<path d="M3 3v18h18M7 15l4-4 3 3 5-6" />, p);
export const IShare = (p: P) => base(<><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5" /></>, p);
export const IUpload = (p: P) => base(<path d="M12 16V4m0 0-4 4m4-4 4 4M4 20h16" />, p);
export const ISettings = (p: P) => base(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>, p);
export const IProps = (p: P) => base(<><path d="M4 6h16M4 12h16M4 18h10" /></>, p);
export const IMarkets = (p: P) => base(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>, p);
export const IFlask = (p: P) => base(<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3" />, p);
export const IX = (p: P) => base(<path d="M6 6l12 12M18 6 6 18" />, p);
export const IMenu = (p: P) => base(<path d="M4 6h16M4 12h16M4 18h16" />, p);
export const IDownload = (p: P) => base(<path d="M12 4v12m0 0-4-4m4 4 4-4M4 20h16" />, p);
export const IArrowUp = (p: P) => base(<path d="M12 19V5m-6 6 6-6 6 6" />, p);
export const IArrowDown = (p: P) => base(<path d="M12 5v14m-6-6 6 6 6-6" />, p);
export const IBolt = (p: P) => base(<path d="M13 2 4 14h7l-1 8 9-12h-7z" />, p);
export const ICheck = (p: P) => base(<><path d="M9 11l3 3 8-8" /><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" /></>, p);
export const ISparkles = (p: P) => base(<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />, p);
export const IHammer = (p: P) => base(<path d="M14 6l4 4M4 20l9-9M12 4l3-1 6 6-1 3-2 .5L13.5 8 12 4z" />, p);
export const ICompare = (p: P) => base(<path d="M4 5h6v14H4zM14 5h6v14h-6z" />, p);
export const IScale = (p: P) => base(<path d="M12 4v16M7 20h10M5 8h14M5 8l-3 6a3 3 0 0 0 6 0zM19 8l-3 6a3 3 0 0 0 6 0z" />, p);
export const ITrendUp = (p: P) => base(<path d="M3 17l6-6 4 4 8-8M15 7h6v6" />, p);
export const ITarget = (p: P) => base(<><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>, p);
export const ISliders = (p: P) => base(<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4" />, p);
export const IBoard = (p: P) => base(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 12h18M10 4v16M15.5 4v16" /></>, p);
export const ILadder = (p: P) => base(<path d="M7 3v18M17 3v18M7 7h10M7 12h10M7 17h10" />, p);
// Line picker on the player page: the main line is a house, alt lines are the ladder up to it, each with its word inside.
// Thin outline and a brighter word, so the word can be read at 16px
const word = (y: number, size: number, text: string) => <text x="12" y={y} textAnchor="middle" fontSize={size} fontWeight="800" className="fill-strong" stroke="none">{text}</text>;
export const IMainHouse = (p: P) => base(<><path strokeWidth={1.3} d="M1 10.5 12 2l11 8.5V22H1zM16.8 5.7V2h3.4v6.3" />{word(18, 6.9, "MAIN")}</>, p);
export const IAltLadder = (p: P) => base(<><path strokeWidth={1.3} d="M2.5 2v20M21.5 2v20M2.5 5.5h19M2.5 18.5h19" />{word(15, 8.3, "ALT")}</>, p);
export const ILink = (p: P) => base(<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />, p);
export const ICoins = (p: P) => base(<><ellipse cx="9" cy="7" rx="6" ry="3" /><path d="M3 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7" /><path d="M9 15v2c0 1.7 2.7 3 6 3s6-1.3 6-3v-5c0-1.7-2.7-3-6-3" /></>, p);
export const ICard = (p: P) => base(<><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M6 16c.6-1.6 1.8-2.4 3-2.4s2.4.8 3 2.4M14 9h4M14 13h4" /></>, p);
export const IReceipt = (p: P) => base(<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3" />, p);
// Plays market tabs: passing, rushing, receiving, touchdowns
export const IFootball = (p: P) => base(<path d="M4 20C3 12 6 4 20 4c1 14-7 17-16 16zM9 15l6-6M10.3 11.2l2.5 2.5M12.8 8.7l2.5 2.5" />, p);
export const IRun = (p: P) => base(<><circle cx="15.5" cy="4" r="1.8" /><path d="M13.5 8.5 10.5 14l4 3 .5 5M10.5 14l-2 4.5h-4M13.5 8.5 9 8l-2.5 3.5M13.5 8.5l2 3.5H19" /></>, p);
export const IHand = (p: P) => base(<path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.9L7 15" />, p);
export const IGoal = (p: P) => base(<path d="M5 3v9h14V3M12 12v9M9 21h6" />, p);
export const IThumb = (p: P) => base(<path d="M7 10v12M15 5.9 14 10h5.8a2 2 0 0 1 2 2.6l-2.4 8a2 2 0 0 1-1.9 1.4H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.8a2 2 0 0 0 1.8-1.1L12 2a3.1 3.1 0 0 1 3 3.9z" />, p);
// Small actions
export const ICopy = (p: P) => base(<><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>, p);
export const ITrash = (p: P) => base(<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />, p);
export const IArchive = (p: P) => base(<><rect x="3" y="4" width="18" height="5" rx="1.5" /><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" /></>, p);
export const IUser = (p: P) => base(<><circle cx="12" cy="8" r="4" /><path d="M5 20a7 7 0 0 1 14 0" /></>, p);
export const IExpandAll = (p: P) => base(<path d="m8 8 4-4 4 4M12 4v16M8 16l4 4 4-4" />, p);
export const ICollapseAll = (p: P) => base(<path d="m8 5 4 4 4-4M12 2v7M12 22v-7M8 19l4-4 4 4M4 12h16" />, p);

/** Yellow warning triangle: be careful with this one. */
export const IWarn = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M3.6 20h16.8L12 4.4z" fill="currentColor" stroke="currentColor" strokeWidth="3.6" strokeLinejoin="round" />
    <path d="M12 9.4v5" stroke="var(--color-bg)" strokeWidth="2.4" strokeLinecap="round" /><circle cx="12" cy="18.2" r="1.4" fill="var(--color-bg)" />
  </svg>
);
const CLOUD = "M7 15.5a4 4 0 0 1 .4-8 5.5 5.5 0 0 1 10.5 1.6 3.3 3.3 0 0 1-.4 6.4z";
export const ISun = (p: P) => base(<><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></>, p);
export const IMoon = (p: P) => base(<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />, p);
export const ICloud = (p: P) => base(<path d={CLOUD} transform="translate(0 1.5)" />, p);
export const ICloudSun = (p: P) => base(<><path d="M8 3v1.5M3.5 5 4.6 6M2.5 10H4M12.5 5l-1 1M5.3 12A3.6 3.6 0 1 1 11 7.6" /><path d={CLOUD} transform="translate(3.6 5.6) scale(.85)" /></>, p);
export const IRain = (p: P) => base(<><path d={CLOUD} transform="translate(0 -1.5)" /><path d="m8 17.5-1 3M12.5 17.5l-1 3M17 17.5l-1 3" /></>, p);
export const ISnow = (p: P) => base(<><path d={CLOUD} transform="translate(0 -1.5)" /><path d="M8 18v.1M12 18v.1M16 18v.1M10 21v.1M14 21v.1" strokeWidth={2.6} /></>, p);
export const IStorm = (p: P) => base(<><path d={CLOUD} transform="translate(0 -1.5)" /><path d="m13 15-3 3.5h3.5L11 22" /></>, p);
export const IFog = (p: P) => base(<path d="M5 8h14M3 12h18M6 16h12" />, p);
export const IWind = (p: P) => base(<path d="M3 9h11a2.7 2.7 0 1 0-2.6-3.5M3 13h15.5a2.7 2.7 0 1 1-2.6 3.5M3 17h7.5" />, p);
export const IDrop = (p: P) => base(<path d="M12 3.5s6 6.2 6 10.5a6 6 0 0 1-12 0c0-4.3 6-10.5 6-10.5z" />, p);
export const IRoof = (p: P) => base(<path d="M3 12c2-5 5.5-7 9-7s7 2 9 7M4 12h16v7H4zM10 19v-4h4v4" />, p);
export const IWallet = (p: P) => base(<><path d="M19 7V5.5A1.5 1.5 0 0 0 17.5 4H5.5a2.5 2.5 0 0 0 0 5H19a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5.5A2.5 2.5 0 0 1 3 17.5v-11" /><path d="M16.5 14.5h.1" /></>, p);
