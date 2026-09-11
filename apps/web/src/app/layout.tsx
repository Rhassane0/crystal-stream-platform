import type { Metadata } from "next";
import { Alexandria, Inter, Readex_Pro } from "next/font/google";
import "./globals.css";

const alexandria = Alexandria({
  subsets: ["arabic", "latin"],
  variable: "--font-display",
});
const readex = Readex_Pro({
  subsets: ["arabic", "latin"],
  variable: "--font-body",
});
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "+Nova — مشغّل الوسائط الاحترافي",
  icons: {
    icon: "/brand-logo.png",
    apple: "/brand-logo.png",
  },
  description:
    "مشغّل وسائط لقوائمك الشخصية والمرخّصة مع تطبيقات للهاتف والتلفاز وإدارة آمنة للأجهزة.",
  openGraph: {
    title: "+Nova — مشغّل الوسائط الاحترافي",
    description: "مشغّل وسائط لقوائمك الشخصية والمرخّصة عبر الهاتف والتلفاز.",
    images: [
      {
        url: "/brand-logo.png",
        width: 512,
        height: 512,
        alt: "+Nova",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "+Nova — مشغّل الوسائط الاحترافي",
    description: "مشغّل وسائط لقوائمك الشخصية والمرخّصة عبر الهاتف والتلفاز.",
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
      data-scroll-behavior="smooth"
      className={`${alexandria.variable} ${readex.variable} ${inter.variable}`}
      suppressHydrationWarning
    >
      <body>{children}</body>
    </html>
  );
}
