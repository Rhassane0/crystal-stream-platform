"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { SiteFooter, useSiteLanguage } from "@/components/site-chrome";

const copy = {
  ar: {
    nav: [
      ["طريقة الاستخدام", "#how"],
      ["المزايا", "#features"],
      ["الأجهزة", "#devices"],
      ["التحميل", "/downloads"],
      ["المساعدة", "/support"],
    ],
    login: "تسجيل الدخول",
    badge: "مشغّل وسائط — أنت تجلب محتواك",
    title: (
      <>
        مشغّل محتواك.<em>بسرعتك. بأدواتك.</em>
      </>
    ),
    lead: "Crystal Stream هو مشغّل وسائط احترافي لقوائمك الشخصية والمرخّصة. نظّم قنواتك، تابع دليل البرامج وشاهد على شاشتك المفضلة — من دون أن نبيع أو نستضيف أي محتوى.",
    download: "حمّل المشغّل",
    account: "لدي حساب",
    privacy: "قائمتك تبقى لك. لا نعرض أي مكتبة محتوى على الصفحة العامة.",
    howLabel: "ابدأ ببساطة",
    howTitle: "ثلاث خطوات وتبدأ",
    howText: "كل ما تحتاجه للوصول إلى قائمتك الخاصة عبر واجهة سريعة وواضحة.",
    steps: [
      ["01", "حمّل التطبيق", "اختر نسخة الهاتف أو التلفاز المتوافقة مع جهازك."],
      [
        "02",
        "أضف قائمتك",
        "استخدم Xtream أو رابط M3U الخاص بك، أو سجّل الدخول لخدمة مُدارة.",
      ],
      [
        "03",
        "شاهد فوراً",
        "رتّب المفضلة، تصفّح دليل البرامج وشغّل المحتوى المرخّص لك.",
      ],
    ],
    featuresLabel: "أداء واضح",
    featuresTitle: "مشغّل مصمم للأداء",
    featuresText: "واجهة هادئة ومحرك تشغيل عملي عبر الهاتف والتلفاز.",
    features: [
      [
        "محرك تشغيل سريع",
        "تشغيل أصلي على Android مع معالجة موثوقة للبث المباشر.",
      ],
      ["دعم واسع للصيغ", "قوائم Xtream وM3U مع تنظيم موحّد وسهل."],
      [
        "دليل قنوات EPG",
        "اعرف ما يُعرض الآن وما سيأتي بعده عندما توفر قائمتك البيانات.",
      ],
      ["جودة حتى 4K", "يدعم الجودة التي يوفرها مصدرُك وإمكانات جهازك."],
      ["مصمم لكل شاشة", "تجربة محسّنة للهاتف وAndroid TV والمتصفح."],
      ["خصوصية أولاً", "لا نبيع محتوى ولا نعرض بيانات دخول قائمتك في الموقع."],
    ],
    demoLabel: "تجربة الواجهة",
    demoTitle: "تحكّم بسيط. مشاهدة مركّزة.",
    demoText:
      "تصميم مستوحى من أجهزة العرض الاحترافية: المعلومات المهمة واضحة، والتحكم قريب، ولا شيء يشتت عن المحتوى الذي اخترته.",
    devicesLabel: "على شاشتك المفضلة",
    devicesTitle: "مشغّلك معك أينما كنت",
    devices: [
      ["Android Mobile", "تصفح سريع وتحكم باللمس"],
      ["Android TV", "واجهة مهيأة للريموت"],
      ["Web", "إدارة الحساب والأجهزة"],
    ],
    readyTitle: "جاهز لتشغيل قائمتك؟",
    readyText:
      "نزّل التطبيق أو سجّل الدخول لإدارة اشتراكك وأجهزتك. تفاصيل الباقات والتفعيل تظهر داخل حسابك فقط.",
  },
  en: {
    nav: [
      ["How it works", "#how"],
      ["Features", "#features"],
      ["Devices", "#devices"],
      ["Downloads", "/downloads"],
      ["Support", "/support"],
    ],
    login: "Sign in",
    badge: "Media player — you bring the content",
    title: (
      <>
        Your content.<em>Your speed. Your tools.</em>
      </>
    ),
    lead: "Crystal Stream is a professional media player for your personal, licensed playlists. Organize channels, follow the programme guide, and watch on your preferred screen—we do not sell or host content.",
    download: "Download the player",
    account: "I have an account",
    privacy:
      "Your playlist stays yours. No content library is shown on the public page.",
    howLabel: "A simple start",
    howTitle: "Three steps and you’re ready",
    howText:
      "Everything you need to access your own playlist through a fast, focused interface.",
    steps: [
      [
        "01",
        "Download the app",
        "Choose the mobile or TV build made for your device.",
      ],
      [
        "02",
        "Add your playlist",
        "Use your Xtream or M3U details, or sign in to a managed service.",
      ],
      [
        "03",
        "Start watching",
        "Organize favorites, browse the guide, and play content you are licensed to access.",
      ],
    ],
    featuresLabel: "Focused performance",
    featuresTitle: "A player designed to perform",
    featuresText:
      "A calm interface and a practical playback engine across phone and TV.",
    features: [
      [
        "Fast playback engine",
        "Native Android playback with robust live-stream handling.",
      ],
      [
        "Broad format support",
        "Xtream and M3U playlists in one organized interface.",
      ],
      [
        "EPG programme guide",
        "See what is on now and next when your source provides guide data.",
      ],
      ["Up to 4K", "Supports the quality offered by your source and device."],
      [
        "Made for every screen",
        "Optimized experiences for mobile, Android TV, and web.",
      ],
      [
        "Privacy first",
        "We do not sell content or expose your playlist credentials on the website.",
      ],
    ],
    demoLabel: "Interface preview",
    demoTitle: "Simple controls. Focused viewing.",
    demoText:
      "Inspired by professional playback surfaces: important information is clear, controls stay close, and nothing distracts from the content you chose.",
    devicesLabel: "Your preferred screen",
    devicesTitle: "Your player, wherever you are",
    devices: [
      ["Android Mobile", "Fast browsing and touch controls"],
      ["Android TV", "A remote-first interface"],
      ["Web", "Account and device management"],
    ],
    readyTitle: "Ready to play your playlist?",
    readyText:
      "Download the app or sign in to manage subscriptions and devices. Package and activation details stay inside your account.",
  },
} as const;

function Brand() {
  return (
    <span className="player-brand">
      <Image src="/brand-logo.png" alt="" width={46} height={46} priority />
      <span>
        CRYSTAL<small>PLAYER</small>
      </span>
    </span>
  );
}

function SolarIcon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <span
      className="solar-icon"
      aria-hidden
      style={{
        width: size,
        height: size,
        WebkitMaskImage: `url("https://api.iconify.design/solar/${name}.svg")`,
        maskImage: `url("https://api.iconify.design/solar/${name}.svg")`,
      }}
    />
  );
}

const heroStars = Array.from({ length: 76 }, (_, index) => ({
  left: `${(index * 37 + 11) % 100}%`,
  top: `${(index * 61 + 7) % 100}%`,
  size: 1 + (index % 3) * 0.65,
  delay: `${(index % 9) * -0.42}s`,
}));

function PhoneMockup({ language }: { language: "ar" | "en" }) {
  const ar = language === "ar";
  return (
    <div className="reference-phone-wrap">
      <div className="reference-chip chip-quality">
        <span>
          <SolarIcon name="4k-bold" size={17} />
        </span>
        <div>
          <strong>4K HDR</strong>
          <small>{ar ? "جودة فائقة" : "Ultra quality"}</small>
        </div>
      </div>
      <div className="reference-chip chip-speed">
        <span>
          <SolarIcon name="bolt-circle-bold" size={17} />
        </span>
        <div>
          <strong>{ar ? "أقل من ثانية" : "Under a second"}</strong>
          <small>{ar ? "زمن الانتقال" : "Switching time"}</small>
        </div>
      </div>
      <div className="reference-chip chip-privacy">
        <span>
          <SolarIcon name="shield-check-bold" size={17} />
        </span>
        <div>
          <strong>{ar ? "صفر تتبع" : "Zero tracking"}</strong>
          <small>{ar ? "خصوصية كاملة" : "Complete privacy"}</small>
        </div>
      </div>
      <div className="reference-phone">
        <div className="phone-notch" />
        <div className="phone-status">
          <span>9:41</span>
          <div>
            <SolarIcon name="wi-fi-router-bold" size={12} />
            <SolarIcon name="battery-full-bold" size={12} />
          </div>
        </div>
        <div className="phone-head">
          <Brand />
          <SolarIcon name="settings-linear" size={17} />
        </div>
        <div className="phone-body">
          <div className="phone-player">
            <div className="smpte-bars" />
            <div className="waveform">
              {Array.from({ length: 23 }, (_, index) => (
                <i
                  key={index}
                  style={{ height: `${8 + ((index * 13) % 31)}px` }}
                />
              ))}
            </div>
            <div className="phone-badges">
              <span>
                LIVE <i />
              </span>
              <b>4K</b>
            </div>
            <div className="phone-program">
              <strong>{ar ? "قناة تجريبية — HD" : "Demo channel — HD"}</strong>
              <small>
                {ar
                  ? "متصل بقائمة التشغيل الخاصة بك • EPG نشط"
                  : "Connected to your playlist • EPG active"}
              </small>
              <div className="phone-progress">
                <span />
              </div>
              <div className="phone-controls">
                <div>
                  <button>
                    <SolarIcon name="pause-bold" size={14} />
                  </button>
                  <button>
                    <SolarIcon name="volume-loud-bold" size={13} />
                  </button>
                  <button>
                    <SolarIcon name="subtitles-bold" size={14} />
                  </button>
                </div>
                <span>10:05 / 38:10</span>
                <button>
                  <SolarIcon name="full-screen-square-bold" size={12} />
                </button>
              </div>
            </div>
          </div>
          <div className="phone-thumbs">
            {[0, 1, 2, 3].map((item) => (
              <span className={item === 1 ? "active" : ""} key={item}>
                <SolarIcon name="tv-bold" size={13} />
              </span>
            ))}
          </div>
        </div>
        <div className="phone-bottom">
          <button className="active">
            <SolarIcon name="play-circle-bold" size={18} />
            <span>{ar ? "المشغل" : "Player"}</span>
          </button>
          <button>
            <SolarIcon name="playlist-2-bold" size={18} />
            <span>{ar ? "قوائمي" : "Lists"}</span>
          </button>
          <button>
            <SolarIcon name="settings-bold" size={18} />
            <span>{ar ? "الإعدادات" : "Settings"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function PublicHome() {
  const { language, setLanguage, direction } = useSiteLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const text = copy[language];

  return (
    <main className="player-landing reference-player-page" dir={direction}>
      <div className="reference-stars" aria-hidden>
        {heroStars.map((star, index) => (
          <i
            key={index}
            style={{
              left: star.left,
              top: star.top,
              width: star.size,
              height: star.size,
              animationDelay: star.delay,
            }}
          />
        ))}
      </div>
      <header className="player-nav">
        <Link href="/" aria-label="Crystal Player">
          <Brand />
        </Link>
        <nav
          aria-label={language === "ar" ? "التنقل الرئيسي" : "Main navigation"}
        >
          {text.nav.map(([label, href]) =>
            href.startsWith("#") ? (
              <a key={href} href={href}>
                {label}
              </a>
            ) : (
              <Link key={href} href={href}>
                {label}
              </Link>
            ),
          )}
        </nav>
        <div className="player-nav-actions">
          <div className="player-language" aria-label="Language switcher">
            <button
              className={language === "ar" ? "active" : ""}
              onClick={() => setLanguage("ar")}
            >
              ع
            </button>
            <button
              className={language === "en" ? "active" : ""}
              onClick={() => setLanguage("en")}
            >
              EN
            </button>
          </div>
          <Link className="player-login nav-download" href="/downloads">
            <SolarIcon name="download-minimalistic-bold" size={15} />
            {language === "ar" ? "حمّل مجاناً" : "Free download"}
          </Link>
          <button
            className="player-menu"
            type="button"
            aria-expanded={menuOpen}
            aria-label="Menu"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <span />
            <span />
          </button>
        </div>
      </header>
      {menuOpen && (
        <nav className="player-mobile-nav">
          {text.nav.map(([label, href]) =>
            href.startsWith("#") ? (
              <a key={href} href={href} onClick={() => setMenuOpen(false)}>
                {label}
              </a>
            ) : (
              <Link key={href} href={href} onClick={() => setMenuOpen(false)}>
                {label}
              </Link>
            ),
          )}
          <Link href="/manage-playlist" onClick={() => setMenuOpen(false)}>
            {text.login}
          </Link>
        </nav>
      )}

      <section className="player-hero reference-hero">
        <div className="player-hero-copy reference-hero-copy">
          <span className="player-pill">
            <i />
            {language === "ar"
              ? "مشغل وسائط احترافي — v2.0"
              : "Professional media player — v2.0"}
          </span>
          <h1>{text.title}</h1>
          <p>
            {language === "ar"
              ? "Crystal Player مشغل وسائط سريع وآمن يدعم قوائم M3U و Xtream Codes API. أضف قوائم التشغيل الخاصة بك، وشاهدها بسلاسة على الهاتف، المتصفح، والتلفاز الذكي — بجودة تصل إلى 4K."
              : text.lead}
          </p>
          <div className="player-hero-actions">
            <Link className="player-gold-button" href="/downloads">
              <SolarIcon name="download-minimalistic-bold" size={18} />
              {language === "ar"
                ? "حمّل التطبيق مجاناً"
                : "Download the app free"}
            </Link>
            <a className="player-ghost-button" href="#devices">
              <SolarIcon name="play-circle-linear" size={19} />
              {language === "ar" ? "جرّب الواجهة" : "Try the interface"}
            </a>
          </div>
          <div className="reference-proof">
            <span className="reference-rating">
              {Array.from({ length: 5 }, (_, index) => (
                <SolarIcon name="star-bold" size={13} key={index} />
              ))}
              <small>
                <b>4.8</b> —{" "}
                {language === "ar" ? "+2,400 تقييم" : "2,400+ reviews"}
              </small>
            </span>
            <i />
            <span>
              <SolarIcon name="download-minimalistic-bold" size={16} />
              <small>
                <b>50K+</b> {language === "ar" ? "تحميل" : "downloads"}
              </small>
            </span>
          </div>
        </div>
        <PhoneMockup language={language} />
      </section>
      <div className="reference-marquee">
        <div>
          {[
            "تشغيل فوري",
            "4K HDR",
            "EPG كامل",
            "M3U + Xtream",
            "بلا إعلانات",
            "مزامنة الأجهزة",
            "ترجمات متعددة",
            "تشغيل فوري",
            "4K HDR",
            "EPG كامل",
            "M3U + Xtream",
            "بلا إعلانات",
          ].map((item, index) => (
            <span key={`${item}-${index}`}>
              <SolarIcon name="stars-bold" size={11} />
              {item}
            </span>
          ))}
        </div>
      </div>

      <section className="player-section player-centered" id="how">
        <span className="player-section-label">
          <SolarIcon name="route-bold" size={13} />
          {text.howLabel}
        </span>
        <h2>{text.howTitle}</h2>
        <p>{text.howText}</p>
        <div className="player-steps">
          {text.steps.map(([number, title, body], index) => (
            <article key={number}>
              <b>{number}</b>
              <span className="step-icon">
                <SolarIcon
                  name={
                    [
                      "download-minimalistic-bold",
                      "playlist-minimalistic-2-bold",
                      "play-circle-bold",
                    ][index]
                  }
                  size={28}
                />
              </span>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="player-feature-band" id="features">
        <div className="player-section player-centered">
          <span className="player-section-label">
            <SolarIcon name="magic-stick-3-bold" size={13} />
            {text.featuresLabel}
          </span>
          <h2>{text.featuresTitle}</h2>
          <p>{text.featuresText}</p>
          <div className="player-features">
            {text.features.map(([title, body], index) => (
              <article key={title}>
                <span>
                  <SolarIcon
                    name={
                      [
                        "bolt-circle-bold",
                        "video-frame-play-horizontal-bold",
                        "calendar-mark-bold",
                        "4k-bold",
                        "devices-bold",
                        "shield-check-bold",
                      ][index]
                    }
                    size={27}
                  />
                </span>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="player-section player-demo">
        <div>
          <span className="player-section-label">{text.demoLabel}</span>
          <h2>{text.demoTitle}</h2>
          <p>{text.demoText}</p>
          <ul>
            <li>✓ Xtream &amp; M3U</li>
            <li>✓ EPG &amp; Favorites</li>
            <li>✓ Android Media3</li>
          </ul>
        </div>
        <div className="player-mini-screen">
          <div className="mini-glow" />
          <span>CRYSTAL PLAYER</span>
          <strong>
            {language === "ar"
              ? "واجهة تضعك في التحكم"
              : "An interface that puts you in control"}
          </strong>
          <div className="mini-progress">
            <i />
          </div>
          <div className="mini-buttons">
            <b>▶</b>
            <i />
            <i />
            <i />
          </div>
        </div>
      </section>
      <section className="player-section player-centered" id="devices">
        <span className="player-section-label">
          <SolarIcon name="devices-bold" size={13} />
          {text.devicesLabel}
        </span>
        <h2>{text.devicesTitle}</h2>
        <div className="player-devices">
          {text.devices.map(([title, body], index) => (
            <article key={title}>
              <span>
                <SolarIcon
                  name={["smartphone-bold", "tv-bold", "monitor-bold"][index]}
                  size={52}
                />
              </span>
              <h3>{title}</h3>
              <p>{body}</p>
              <small>{index < 2 ? "AVAILABLE" : "ACCOUNT PORTAL"}</small>
            </article>
          ))}
        </div>
      </section>
      <section className="player-ready">
        <Image src="/brand-logo.png" alt="" width={84} height={84} />
        <div>
          <h2>{text.readyTitle}</h2>
          <p>{text.readyText}</p>
        </div>
        <div>
          <Link className="player-gold-button" href="/downloads">
            {text.download}
          </Link>
          <Link className="player-ghost-button" href="/manage-playlist">
            {text.login}
          </Link>
        </div>
      </section>
      <SiteFooter language={language} />
    </main>
  );
}
