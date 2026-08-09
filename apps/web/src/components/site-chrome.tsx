"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

export type Language = "ar" | "en";

const navigation = {
  ar: [
    ["الرئيسية", "/"],
    ["الاشتراكات", "/subscriptions"],
    ["تحميل التطبيقات", "/downloads"],
    ["إدارة الجهاز", "/manage-playlist"],
    ["حسابي", "/dashboard"],
    ["الدعم", "/support"],
    ["تواصل معنا", "/contact"],
  ],
  en: [
    ["Home", "/"],
    ["Subscriptions", "/subscriptions"],
    ["Downloads", "/downloads"],
    ["Manage Playlist", "/manage-playlist"],
    ["My account", "/dashboard"],
    ["Support", "/support"],
    ["Contact", "/contact"],
  ],
} as const;

export function useSiteLanguage() {
  const [language, setLanguage] = useState<Language>("ar");

  useEffect(() => {
    const saved = window.localStorage.getItem("platform-language");
    if (saved !== "ar" && saved !== "en") return;
    const frame = window.requestAnimationFrame(() => setLanguage(saved));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    window.localStorage.setItem("platform-language", language);
  }, [language]);

  return { language, setLanguage, direction: language === "ar" ? "rtl" : "ltr" } as const;
}

export function SiteHeader({ language, setLanguage }: { language: Language; setLanguage: (language: Language) => void }) {
  return (
    <header className="topbar">
      <Link className="brand" href="/" aria-label="N Player home">
        <Image src="/brand-logo.png" alt="N Player" width={48} height={48} priority />
        <span>N PLAYER<small>PREMIUM MEDIA</small></span>
      </Link>
      <nav aria-label={language === "ar" ? "التنقل الرئيسي" : "Main navigation"}>
        {navigation[language].map(([label, href]) => <Link href={href} key={href}>{label}</Link>)}
      </nav>
      <div className="header-actions">
        <div className="language-switch" aria-label="Language switcher">
          <button className={language === "ar" ? "selected" : ""} onClick={() => setLanguage("ar")}>ع</button>
          <button className={language === "en" ? "selected" : ""} onClick={() => setLanguage("en")}>EN</button>
        </div>
        <Link className="gold-button header-cta" href="/dashboard">
          {language === "ar" ? "حسابي" : "My account"}
        </Link>
      </div>
    </header>
  );
}

export function SiteFooter({ language }: { language: Language }) {
  return (
    <footer>
      <div className="footer-brand">
        <Image src="/brand-logo.png" alt="N Player" width={54} height={54} />
        <div><strong>N PLAYER</strong><small>{language === "ar" ? "مشغّل وسائط احترافي" : "Premium media player"}</small></div>
      </div>
      <div className="footer-links">
        <Link href="/downloads">{language === "ar" ? "التطبيقات" : "Downloads"}</Link>
        <Link href="/support">{language === "ar" ? "الدعم" : "Support"}</Link>
        <Link href="/legal">{language === "ar" ? "الشروط والخصوصية" : "Legal & privacy"}</Link>
        <Link href="/contact">{language === "ar" ? "التواصل" : "Contact"}</Link>
      </div>
      <small>© 2026 N Player. {language === "ar" ? "جميع الحقوق محفوظة." : "All rights reserved."}</small>
    </footer>
  );
}

export function PageIntro({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <section className="page-intro">
      <span>{eyebrow}</span>
      <h1>{title}</h1>
      <p>{description}</p>
    </section>
  );
}
