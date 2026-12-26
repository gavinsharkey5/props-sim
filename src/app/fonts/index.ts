import localFont from "next/font/local";

// Google Fonts files kept in the repo, so a build never waits on Google (its downloads failed two Vercel builds).
// "latin" covers normal text. "-ext" adds letters like the č and ć in Dončić and downloads only when a page has one:
// globals.css lists it first, and its unicode-range leaves everything else to "latin". next/font needs these values written out in full.
export const inter = localFont({ src: "./inter-latin.woff2", weight: "100 900", variable: "--font-inter" });
export const interExt = localFont({ src: "./inter-latin-ext.woff2", weight: "100 900", variable: "--font-inter-ext", preload: false, adjustFontFallback: false, declarations: [{ prop: "unicode-range", value: "U+0100-02ba, U+02bd-02c5, U+02c7-02cc, U+02ce-02d7, U+02dd-02ff, U+0304, U+0308, U+0329, U+1d00-1dbf, U+1e00-1e9f, U+1ef2-1eff, U+2020, U+20a0-20ab, U+20ad-20c4, U+2113, U+2c60-2c7f, U+a720-a7ff" }] });
export const plex = localFont({ src: "./plex-latin.woff2", weight: "400 700", variable: "--font-plex" });
export const plexExt = localFont({ src: "./plex-latin-ext.woff2", weight: "400 700", variable: "--font-plex-ext", preload: false, adjustFontFallback: false, declarations: [{ prop: "unicode-range", value: "U+0100-02ba, U+02bd-02c5, U+02c7-02cc, U+02ce-02d7, U+02dd-02ff, U+0304, U+0308, U+0329, U+1d00-1dbf, U+1e00-1e9f, U+1ef2-1eff, U+2020, U+20a0-20ab, U+20ad-20c4, U+2113, U+2c60-2c7f, U+a720-a7ff" }] });
export const manrope = localFont({ src: "./manrope-latin.woff2", weight: "200 800", variable: "--font-manrope" });
export const manropeExt = localFont({ src: "./manrope-latin-ext.woff2", weight: "200 800", variable: "--font-manrope-ext", preload: false, adjustFontFallback: false, declarations: [{ prop: "unicode-range", value: "U+0100-02ba, U+02bd-02c5, U+02c7-02cc, U+02ce-02d7, U+02dd-02ff, U+0304, U+0308, U+0329, U+1d00-1dbf, U+1e00-1e9f, U+1ef2-1eff, U+2020, U+20a0-20ab, U+20ad-20c4, U+2113, U+2c60-2c7f, U+a720-a7ff" }] });
