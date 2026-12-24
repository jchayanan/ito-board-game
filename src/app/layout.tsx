import type { Metadata, Viewport } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "วงนี้มี ITO | เล่นกับเพื่อน",
  description: "เกมเรียงเลขใบ้คำออนไลน์ เล่นพร้อมกันบนมือถือ",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "วงนี้มี ITO" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#f3eee5",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="th"><body>{children}</body></html>;
}
