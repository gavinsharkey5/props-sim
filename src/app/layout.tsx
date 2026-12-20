import type { Metadata } from "next";
import { IBM_Plex_Sans, Inter, Manrope } from "next/font/google";
import "./globals.css";
import AppShell from "@/components/AppShell";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex" });
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope" });
// apply the saved look before first paint (no flash)
const themeScript = `try{var st=JSON.parse(localStorage.getItem("propsim-v1")||"{}").state?.settings||{};if(st.theme)document.documentElement.dataset.theme=st.theme;document.documentElement.dataset.shell=st.shell||"rail"}catch(e){}`;

export const metadata: Metadata = {
  title: "BetPropsRight — Player Prop Research & Simulator",
  description: "Research player props and turn your projections into fair odds and edge.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className={`${inter.variable} ${plex.variable} ${manrope.variable} font-sans antialiased`}>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
