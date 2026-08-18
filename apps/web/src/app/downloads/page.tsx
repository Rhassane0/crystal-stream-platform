"use client";

import Link from "next/link";
import { PageIntro, SiteFooter, SiteHeader, useSiteLanguage } from "@/components/site-chrome";

const content = {
  ar: {
    eyebrow: "التطبيقات", title: "حمّل Crystal Stream على جهازك", description: "اختر إصدار جهازك. روابط المتاجر والملفات المباشرة أدناه تجريبية وسيتم استبدالها بروابط الإصدار الرسمية.",
    download: "تحميل التطبيق", store: "فتح المتجر", direct: "تحميل مباشر", available: "متاح قريباً",
    devices: [["Android Mobile", "هاتف وجهاز لوحي", "APK"], ["Android TV", "تلفاز وTV Box", "APK"], ["iPhone & iPad", "iOS", "IPA"], ["Apple TV", "tvOS", "App Store"]],
    note: "للأمان، ننصح دائماً باستخدام متاجر التطبيقات الرسمية. ملفات APK وIPA المباشرة ستظهر هنا فقط بعد توقيعها والتحقق منها.",
  },
  en: {
    eyebrow: "Applications", title: "Get Crystal Stream for your device", description: "Choose your platform. The store and direct-file actions below are placeholders until official releases are available.",
    download: "Download app", store: "Open store", direct: "Direct download", available: "Coming soon",
    devices: [["Android Mobile", "Phone and tablet", "APK"], ["Android TV", "Television and TV box", "APK"], ["iPhone & iPad", "iOS", "IPA"], ["Apple TV", "tvOS", "App Store"]],
    note: "For security, official app stores are always recommended. Direct APK and IPA files will appear here only after signing and verification.",
  },
} as const;

export default function DownloadsPage() {
  const { language, setLanguage, direction } = useSiteLanguage(); const text = content[language];
  return <main className="site-shell" dir={direction}>
    <SiteHeader language={language} setLanguage={setLanguage} />
    <PageIntro eyebrow={text.eyebrow} title={text.title} description={text.description} />
    <section className="page-content download-grid">
      {text.devices.map(([name, subtitle, format], index) => <article className="download-card" key={name}>
        <div className="platform-symbol">{["A", "TV", "iOS", "tv"][index]}</div><span className="status-pill">{text.available}</span>
        <h2>{name}</h2><p>{subtitle}</p><small>{format}</small>
        <div><button className="gold-button" disabled>{index < 2 ? text.direct : text.store}</button><Link className="outline-button" href="/support">{language === "ar" ? "دليل التثبيت" : "Install guide"}</Link></div>
      </article>)}
    </section>
    <aside className="info-banner">ⓘ {text.note}</aside>
    <SiteFooter language={language} />
  </main>;
}
