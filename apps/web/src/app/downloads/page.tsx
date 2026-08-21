"use client";

import Link from "next/link";
import { PageIntro, SiteFooter, SiteHeader, useSiteLanguage } from "@/components/site-chrome";

const androidDownloadBaseUrl =
  "https://kccccpvtzuurxjfttkry.supabase.co/storage/v1/object/public/app-downloads";

const androidDownloads = [
  {
    format: "APK · 16.2 MB",
    href: `${androidDownloadBaseUrl}/crystal-stream-mobile-debug.apk`,
    name: "Android Mobile",
    subtitle: { ar: "هاتف وجهاز لوحي", en: "Phone and tablet" },
    symbol: "A",
  },
  {
    format: "APK · 20.2 MB",
    href: `${androidDownloadBaseUrl}/crystal-stream-tv-debug.apk`,
    name: "Android TV",
    subtitle: { ar: "تلفاز وTV Box", en: "Television and TV box" },
    symbol: "TV",
  },
] as const;

const comingSoon = [
  { format: "IPA", name: "iPhone & iPad", subtitle: "iOS", symbol: "iOS" },
  { format: "App Store", name: "Apple TV", subtitle: "tvOS", symbol: "tv" },
] as const;

const content = {
  ar: {
    available: "نسخة اختبار متاحة",
    comingSoon: "متاح قريباً",
    description: "حمّل نسخة Android الاختبارية مباشرة لتجربتها على هاتف أو تلفاز حقيقي.",
    direct: "تحميل APK",
    eyebrow: "التطبيقات",
    guide: "دليل التثبيت",
    note: "هذه ملفات Debug مخصصة للاختبار وليست إصدار متجر نهائياً. قد يطلب Android السماح بالتثبيت من هذا المصدر. لا تشارك بيانات IPTV داخل تقارير عامة.",
    store: "فتح المتجر",
    title: "حمّل Crystal Stream على جهازك",
  },
  en: {
    available: "Test build available",
    comingSoon: "Coming soon",
    description: "Download the Android test builds directly and try them on a real phone or television.",
    direct: "Download APK",
    eyebrow: "Applications",
    guide: "Install guide",
    note: "These are debug files for testing, not final store releases. Android may ask you to allow installation from this source. Do not share IPTV credentials in public test reports.",
    store: "Open store",
    title: "Get Crystal Stream for your device",
  },
} as const;

export default function DownloadsPage() {
  const { language, setLanguage, direction } = useSiteLanguage();
  const text = content[language];

  return <main className="site-shell" dir={direction}>
    <SiteHeader language={language} setLanguage={setLanguage} />
    <PageIntro eyebrow={text.eyebrow} title={text.title} description={text.description} />
    <section className="page-content download-grid">
      {androidDownloads.map((device) => <article className="download-card" key={device.name}>
        <div className="platform-symbol">{device.symbol}</div>
        <span className="status-pill">{text.available}</span>
        <h2>{device.name}</h2>
        <p>{device.subtitle[language]}</p>
        <small>{device.format}</small>
        <div>
          <a className="gold-button" download href={device.href}>{text.direct}</a>
          <Link className="outline-button" href="/support">{text.guide}</Link>
        </div>
      </article>)}
      {comingSoon.map((device) => <article className="download-card" key={device.name}>
        <div className="platform-symbol">{device.symbol}</div>
        <span className="status-pill">{text.comingSoon}</span>
        <h2>{device.name}</h2>
        <p>{device.subtitle}</p>
        <small>{device.format}</small>
        <div>
          <button className="gold-button" disabled>{text.store}</button>
          <Link className="outline-button" href="/support">{text.guide}</Link>
        </div>
      </article>)}
    </section>
    <aside className="info-banner">ⓘ {text.note}</aside>
    <SiteFooter language={language} />
  </main>;
}
