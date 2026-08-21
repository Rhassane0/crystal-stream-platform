import type { Metadata } from "next";
import { Manrope, Noto_Kufi_Arabic } from "next/font/google";
import "./globals.css";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-latin" });
const notoKufi = Noto_Kufi_Arabic({
  subsets: ["arabic"],
  variable: "--font-arabic",
});
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "CRYSTAL STREAM - IPTV",
  description: "منصة Crystal Stream للمشاهدة وإدارة الحساب وتحميل التطبيقات.",
  openGraph: {
    title: "CRYSTAL STREAM - IPTV",
    description: "تجربة مشاهدة موحدة عبر جميع الشاشات.",
    images: [
      { url: "/brand-logo.png", width: 512, height: 512, alt: "Crystal Stream" },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "CRYSTAL STREAM - IPTV",
    description: "تجربة مشاهدة موحدة عبر جميع الشاشات.",
    images: ["/brand-logo.png"],
  },
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${manrope.variable} ${notoKufi.variable}`}
      suppressHydrationWarning
    >
      <body>{children}</body>
    </html>
  );
}
