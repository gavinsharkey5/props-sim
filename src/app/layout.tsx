import type { Metadata } from "next";
import "./globals.css";
import AppShell from "@/components/AppShell";
import { inter, interExt, manrope, manropeExt, plex, plexExt } from "./fonts";

// on <html>, not <body>: --font-sans is set there and can only use font variables from the same element
const fonts = [inter, interExt, plex, plexExt, manrope, manropeExt].map((f) => f.variable).join(" ");
// apply the saved look before first paint (no flash)
const themeScript = `try{var st=JSON.parse(localStorage.getItem("propsim-v1")||"{}").state?.settings||{};if(st.theme)document.documentElement.dataset.theme=st.theme}catch(e){}`;

export const metadata: Metadata = {
  title: "BetPropsRight — Player Prop Research & Simulator",
  description: "Research player props and turn your projections into fair odds and edge.",
  // name iPhones and iPads fill in for Add to Home Screen
  other: { "apple-mobile-web-app-title": "BetPropsRight" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${fonts}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className="font-sans antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
