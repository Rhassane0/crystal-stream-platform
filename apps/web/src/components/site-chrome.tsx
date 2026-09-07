"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

export type Language = "ar" | "en";

let cachedLanguage: Language | null = null;

const navigation = {
  ar: [
    ["الرئيسية", "/"],
    ["الاشتراكات", "/subscriptions"],
    ["تحميل التطبيقات", "/downloads"],
    ["إدارة الجهاز", "/manage-playlist"],
    ["الدعم", "/support"],
  ],
  en: [
    ["Home", "/"],
    ["Subscriptions", "/subscriptions"],
    ["Downloads", "/downloads"],
    ["Manage Playlist", "/manage-playlist"],
    ["Support", "/support"],
  ],
} as const;

export function useSiteLanguage() {
  const [language, setLanguageState] = useState<Language>(
    () => cachedLanguage ?? "ar",
  );

  useEffect(() => {
    let cancelled = false;
    const saved = window.localStorage.getItem("platform-language");
    if (saved !== "ar" && saved !== "en") return;
    cachedLanguage = saved;
    queueMicrotask(() => {
      if (!cancelled) setLanguageState(saved);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  }, [language]);

  const setLanguage = useCallback((nextLanguage: Language) => {
    cachedLanguage = nextLanguage;
    window.localStorage.setItem("platform-language", nextLanguage);
    setLanguageState(nextLanguage);
  }, []);

  return {
    language,
    setLanguage,
    direction: language === "ar" ? "rtl" : "ltr",
  } as const;
}

export function SiteHeader({
  language,
  setLanguage,
}: {
  language: Language;
  setLanguage: (language: Language) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <>
      <header className="topbar">
        <Link className="brand" href="/" aria-label="Crystal Stream home">
          <Image
            src="/brand-logo.png"
            alt="Crystal Stream"
            width={48}
            height={48}
            priority
          />
          <span>
            CRYSTAL<small>STREAM</small>
          </span>
        </Link>
        <nav
          aria-label={language === "ar" ? "التنقل الرئيسي" : "Main navigation"}
        >
          {navigation[language].map(([label, href]) => (
            <Link href={href} key={href}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="header-actions">
          <div className="language-switch" aria-label="Language switcher">
            <button
              className={language === "ar" ? "selected" : ""}
              onClick={() => setLanguage("ar")}
            >
              ع
            </button>
            <button
              className={language === "en" ? "selected" : ""}
              onClick={() => setLanguage("en")}
            >
              EN
            </button>
          </div>
          <Link
            className="account-button"
            href="/profile"
            aria-label={language === "ar" ? "حسابي" : "My account"}
          >
            <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
              <circle
                cx="12"
                cy="8"
                r="3.5"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <path
                d="M5.5 19c.8-3.2 3-4.8 6.5-4.8s5.7 1.6 6.5 4.8"
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="1.8"
              />
            </svg>
          </Link>
          <button
            className="menu-toggle"
            type="button"
            aria-expanded={menuOpen}
            aria-controls="mobile-site-navigation"
            aria-label="Open menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span />
            <span />
          </button>
        </div>
      </header>
      <div
        id="mobile-site-navigation"
        className={`mobile-navigation${menuOpen ? " open" : ""}`}
      >
        <div className="mobile-navigation-panel">
          <span className="section-label">CRYSTAL STREAM</span>
          <nav aria-label="Mobile navigation">
            {navigation[language].map(([label, href], index) => (
              <Link href={href} key={href} onClick={() => setMenuOpen(false)}>
                <small>{String(index + 1).padStart(2, "0")}</small>
                <span>{label}</span>
              </Link>
            ))}
          </nav>
        </div>
        <button
          className="mobile-navigation-backdrop"
          type="button"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
        />
      </div>
    </>
  );
}

export function SiteFooter({ language }: { language: Language }) {
  return (
    <footer>
      <div className="footer-brand">
        <Image
          src="/brand-logo.png"
          alt="Crystal Stream"
          width={54}
          height={54}
        />
        <div>
          <strong>CRYSTAL STREAM</strong>
          <small>
            {language === "ar" ? "مشغّل وسائط احترافي" : "Premium media player"}
          </small>
        </div>
      </div>
      <div className="footer-links">
        <Link href="/downloads">
          {language === "ar" ? "التطبيقات" : "Downloads"}
        </Link>
        <Link href="/support">{language === "ar" ? "الدعم" : "Support"}</Link>
        <Link href="/legal">
          {language === "ar" ? "الشروط والخصوصية" : "Legal & privacy"}
        </Link>
        <Link href="/contact">{language === "ar" ? "التواصل" : "Contact"}</Link>
      </div>
      <small>
        © 2026 Crystal Stream.{" "}
        {language === "ar" ? "جميع الحقوق محفوظة." : "All rights reserved."}
      </small>
    </footer>
  );
}

export function PageIntro({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <section className="page-intro">
      <span>{eyebrow}</span>
      <h1>{title}</h1>
      <p>{description}</p>
    </section>
  );
}
