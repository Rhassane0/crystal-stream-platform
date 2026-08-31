"use client";

import { useEffect, useRef } from "react";
import { SiteFooter, SiteHeader, useSiteLanguage } from "@/components/site-chrome";

const androidDownloadBaseUrl =
  "https://kccccpvtzuurxjfttkry.supabase.co/storage/v1/object/public/app-downloads";

const downloadsCopy = {
  ar: {
    badge: "CRYSTAL PLAYER — تحميل مباشر وآمن",
    title: "حمّل تطبيق",
    description: "اختر نسخة جهازك — التحميل مباشر من سيرفراتنا الرسمية، بلا متجرات وبلا تتبع.",
    mobileDescription: "هاتف • تابلت — Android 7+",
    tvDescription: "TV Box • Smart TV • Fire Stick",
    iosDescription: "iPhone • iPad — قريباً",
    appleTvDescription: "Apple TV 4K • tvOS — قريباً",
    download: "تحميل التطبيق",
    comingSoon: "قريباً",
    safeDownload: "تحميل آمن من سيرفراتنا",
    noPermissions: "بلا إذنات غير ضرورية",
    automaticUpdates: "تحديث تلقائي داخل التطبيق",
  },
  en: {
    badge: "CRYSTAL PLAYER — DIRECT & SECURE DOWNLOAD",
    title: "Download the app",
    description: "Choose your device edition — download directly from our official servers, with no stores and no tracking.",
    mobileDescription: "Phone • Tablet — Android 7+",
    tvDescription: "TV Box • Smart TV • Fire Stick",
    iosDescription: "iPhone • iPad — Coming soon",
    appleTvDescription: "Apple TV 4K • tvOS — Coming soon",
    download: "Download app",
    comingSoon: "Coming soon",
    safeDownload: "Secure download from our servers",
    noPermissions: "No unnecessary permissions",
    automaticUpdates: "Automatic in-app updates",
  },
} as const;

function DownloadIconFrame({
  kind,
}: {
  kind: "tv" | "mobile" | "ios";
}) {
  return (
    <div className="downloads-card-icon" aria-hidden="true">
      <div className="ring" />
      {kind === "tv" ? (
        <svg viewBox="0 0 24 24" fill="none">
          <rect
            x="2"
            y="3.5"
            width="20"
            height="13"
            rx="2.5"
            stroke="url(#gold)"
            strokeWidth="1.8"
          />
          <path
            d="M7 20h10M9 16.5v3.5M15 16.5v3.5"
            stroke="url(#gold)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M8 7l2.5 3H8.8L6 7h2zM16 7l-2.5 3h1.7L18 7h-2z"
            fill="url(#gold)"
            opacity=".5"
          />
        </svg>
      ) : kind === "mobile" ? (
        <svg viewBox="0 0 24 24" fill="none">
          <rect
            x="6.5"
            y="1.5"
            width="11"
            height="21"
            rx="3"
            stroke="url(#gold)"
            strokeWidth="1.8"
          />
          <path
            d="M10.5 4.5h3"
            stroke="url(#gold)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="12" cy="19.5" r="1" fill="url(#gold)" />
          <path
            d="M9 12l2-2.5-1.5-.5L12 7l-.5 2 1.5.5L11 12"
            stroke="url(#gold)"
            strokeWidth="1.3"
            fill="none"
            strokeLinejoin="round"
            opacity=".7"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M16.8 12.7c0-2.2 1.8-3.3 1.9-3.4-1-1.5-2.6-1.7-3.2-1.7-1.4-.1-2.7.8-3.4.8-.7 0-1.7-.8-2.8-.8-1.4 0-2.8.9-3.5 2.2-1.5 2.6-.4 6.5 1 8.6.7 1 1.5 2.1 2.6 2.1 1 0 1.5-.7 2.8-.7s1.7.7 2.8.7c1.2 0 1.9-1 2.6-2.1.8-1.1 1.1-2.2 1.1-2.2s-1.8-.7-1.9-3.5Z" stroke="url(#gold)" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M14.6 5.8c.6-.7 1-1.7.9-2.8-.9 0-2 .6-2.6 1.3-.6.7-1 1.7-.9 2.7 1 .1 2-.5 2.6-1.2Z" stroke="url(#gold)" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
}

export default function DownloadsPage() {
  const { language, setLanguage, direction } = useSiteLanguage();
  const copy = downloadsCopy[language];
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    let frame = 0;
    let width = 0;
    let height = 0;
    const stars: Array<{ x: number; y: number; r: number; o: number; tw: number; vy: number }> = [];
    const gold: Array<{ x: number; y: number; r: number; o: number; tw: number; vy: number; vx: number }> = [];
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars.length = 0;
      gold.length = 0;
      for (let i = 0; i < Math.floor((width * height) / 16000); i += 1) {
        stars.push({ x: Math.random() * width, y: Math.random() * height, r: Math.random() * 1.3 + 0.3, o: Math.random() * 0.5 + 0.1, tw: Math.random() * 0.025 + 0.006, vy: -(Math.random() * 0.04 + 0.008) });
      }
      for (let i = 0; i < Math.floor(width / 45); i += 1) {
        gold.push({ x: Math.random() * width, y: Math.random() * height, r: Math.random() * 2 + 0.6, o: Math.random() * 0.4 + 0.1, tw: Math.random() * 0.018 + 0.005, vy: -(Math.random() * 0.28 + 0.1), vx: (Math.random() - 0.5) * 0.12 });
      }
    };
    const draw = () => {
      context.clearRect(0, 0, width, height);
      stars.forEach((star) => {
        star.o += star.tw;
        if (star.o > 0.65 || star.o < 0.06) star.tw = -star.tw;
        star.y += star.vy;
        if (star.y < -3) star.y = height + 3;
        context.fillStyle = `rgba(226,232,240,${star.o.toFixed(2)})`;
        context.beginPath(); context.arc(star.x, star.y, star.r, 0, Math.PI * 2); context.fill();
      });
      gold.forEach((particle) => {
        particle.o += particle.tw;
        if (particle.o > 0.5 || particle.o < 0.06) particle.tw = -particle.tw;
        particle.y += particle.vy; particle.x += particle.vx;
        if (particle.y < -8) { particle.y = height + 8; particle.x = Math.random() * width; }
        const gradient = context.createRadialGradient(particle.x, particle.y, 0, particle.x, particle.y, particle.r * 3);
        gradient.addColorStop(0, `rgba(232,201,122,${particle.o.toFixed(2)})`); gradient.addColorStop(1, "transparent");
        context.fillStyle = gradient; context.beginPath(); context.arc(particle.x, particle.y, particle.r * 3, 0, Math.PI * 2); context.fill();
      });
      frame = requestAnimationFrame(draw);
    };
    resize(); draw(); window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame); window.removeEventListener("resize", resize);
    };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const card = e.currentTarget;
    const rect = card.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    card.style.transform = `perspective(1200px) rotateY(${(px * 5).toFixed(2)}deg) rotateX(${(-py * 5).toFixed(2)}deg) translateY(-10px)`;
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLElement>) => {
    const card = e.currentTarget;
    card.style.transform = "";
  };

  return (
    <main className="site-shell downloads-page" dir={direction}>
      <SiteHeader language={language} setLanguage={setLanguage} />
      <canvas ref={canvasRef} className="downloads-canvas" aria-hidden="true" />

      <section className="downloads-hero">
        <div className="downloads-badge disp">
          <span className="downloads-badge-dot" />
          {copy.badge}
        </div>
        <h1 className="disp">
          {copy.title}
          <br />
          <span>Crystal Stream</span>
        </h1>
        <p className="disp">
          {copy.description}
        </p>
      </section>

      <section className="downloads-grid" style={{ direction: "ltr" }}>
        <article className="downloads-card mobile group" dir={direction} onMouseMove={handleMouseMove} onMouseLeave={handleMouseLeave}>
          <div
            className="downloads-card-glow"
            style={{ background: "#46D369" }}
          />
          <span className="downloads-card-tag">
            <i />
            MOBILE EDITION
          </span>
          <DownloadIconFrame kind="mobile" />
          <h2>Android Mobile</h2>
          <p>{copy.mobileDescription}</p>
          <div className="downloads-chip-row">
            <span className="downloads-chip downloads-chip-gold">
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="M6 2h12v4H6zM18.5 4H19a2 2 0 012 2v13a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2h.5M8 11h8M8 15h5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              APK
            </span>
            <span className="downloads-chip downloads-chip-dim">
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 4h16v16H4z M4 9h16 M9 4v5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect
                  x="6"
                  y="12"
                  width="5"
                  height="5"
                  rx="1"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
                <path
                  d="M14 12.5h4M14 15h4"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
              16.2 MB
            </span>
          </div>
          <a
            className="downloads-button"
            download
            href={`${androidDownloadBaseUrl}/crystal-stream-mobile-debug.apk`}
          >
            <div className="downloads-button-inner">
              <div className="downloads-button-icon">
                <svg viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 3v12m0 0l-4.5-4.5M12 15l4.5-4.5"
                    stroke="#070E1A"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M4 17.5v1a2.5 2.5 0 002.5 2.5h11a2.5 2.5 0 002.5-2.5v-1"
                    stroke="#070E1A"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div className="downloads-button-copy">
                <span className="downloads-button-title">{copy.download}</span>
                <span className="downloads-button-subtitle">
                  Android Mobile — 16.2 MB
                </span>
              </div>
            </div>
            <div className="downloads-button-badge">
              <b>16.2 MB</b>
              <i />
            </div>
          </a>
          <div className="downloads-mini">
            <span>
              <i className="downloads-mini-ic">✓</i>ARM64
            </span>
            <span>
              <i className="downloads-mini-ic">✓</i>Android 7+
            </span>
            <span>
              <i className="downloads-mini-ic">✓</i>v2.0.1
            </span>
          </div>
        </article>

        <article className="downloads-card tv group" dir={direction} onMouseMove={handleMouseMove} onMouseLeave={handleMouseLeave}>
          <div
            className="downloads-card-glow"
            style={{ background: "#4FD8E8" }}
          />
          <span className="downloads-card-tag">
            <i />
            TV EDITION
          </span>
          <DownloadIconFrame kind="tv" />
          <h2>Android TV</h2>
          <p>{copy.tvDescription}</p>
          <div className="downloads-chip-row">
            <span className="downloads-chip downloads-chip-gold">
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="M6 2h12v4H6zM18.5 4H19a2 2 0 012 2v13a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2h.5M8 11h8M8 15h5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              APK
            </span>
            <span className="downloads-chip downloads-chip-dim">
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 4h16v16H4z M4 9h16 M9 4v5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect
                  x="6"
                  y="12"
                  width="5"
                  height="5"
                  rx="1"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
                <path
                  d="M14 12.5h4M14 15h4"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
              20.2 MB
            </span>
          </div>
          <a
            className="downloads-button"
            download
            href={`${androidDownloadBaseUrl}/crystal-stream-tv-debug.apk`}
          >
            <div className="downloads-button-inner">
              <div className="downloads-button-icon">
                <svg viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 3v12m0 0l-4.5-4.5M12 15l4.5-4.5"
                    stroke="#070E1A"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M4 17.5v1a2.5 2.5 0 002.5 2.5h11a2.5 2.5 0 002.5-2.5v-1"
                    stroke="#070E1A"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div className="downloads-button-copy">
                <span className="downloads-button-title">{copy.download}</span>
                <span className="downloads-button-subtitle">
                  Android TV — 20.2 MB
                </span>
              </div>
            </div>
            <div className="downloads-button-badge">
              <b>20.2 MB</b>
              <i />
            </div>
          </a>
          <div className="downloads-mini">
            <span>
              <i className="downloads-mini-ic">✓</i>ARM64
            </span>
            <span>
              <i className="downloads-mini-ic">✓</i>Android 5+
            </span>
            <span>
              <i className="downloads-mini-ic">✓</i>v2.0.1
            </span>
          </div>
        </article>

        <article className="downloads-card coming-soon group" dir={direction} onMouseMove={handleMouseMove} onMouseLeave={handleMouseLeave}>
          <div className="downloads-card-glow" style={{ background: "#8CA3C0" }} />
          <span className="downloads-card-tag"><i />IOS EDITION</span>
          <DownloadIconFrame kind="mobile" />
          <h2>iOS</h2>
          <p>{copy.iosDescription}</p>
          <div className="downloads-chip-row">
            <span className="downloads-chip downloads-chip-dim">APP STORE</span>
            <span className="downloads-chip downloads-chip-dim">COMING SOON</span>
          </div>
          <div className="downloads-button downloads-button-disabled" aria-disabled="true">
            <div className="downloads-button-inner">
              <div className="downloads-button-icon">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M16.8 12.7c0-2.2 1.8-3.3 1.9-3.4-1-1.5-2.6-1.7-3.2-1.7-1.4-.1-2.7.8-3.4.8-.7 0-1.7-.8-2.8-.8-1.4 0-2.8.9-3.5 2.2-1.5 2.6-.4 6.5 1 8.6.7 1 1.5 2.1 2.6 2.1 1 0 1.5-.7 2.8-.7s1.7.7 2.8.7c1.2 0 1.9-1 2.6-2.1.8-1.1 1.1-2.2 1.1-2.2s-1.8-.7-1.9-3.5Z" stroke="#070E1A" strokeWidth="1.4" strokeLinejoin="round" />
                  <path d="M14.6 5.8c.6-.7 1-1.7.9-2.8-.9 0-2 .6-2.6 1.3-.6.7-1 1.7-.9 2.7 1 .1 2-.5 2.6-1.2Z" stroke="#070E1A" strokeWidth="1.4" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="downloads-button-copy">
                <span className="downloads-button-title">{copy.comingSoon}</span>
                <span className="downloads-button-subtitle">iOS edition</span>
              </div>
            </div>
          </div>
          <div className="downloads-mini"><span><i className="downloads-mini-ic">•</i>iPhone</span><span><i className="downloads-mini-ic">•</i>iPad</span></div>
        </article>

        <article className="downloads-card coming-soon apple-tv group" dir={direction} onMouseMove={handleMouseMove} onMouseLeave={handleMouseLeave}>
          <div className="downloads-card-glow" style={{ background: "#6b8cff" }} />
          <span className="downloads-card-tag"><i />APPLE TV</span>
          <DownloadIconFrame kind="tv" />
          <h2>Apple TV</h2>
          <p>{copy.appleTvDescription}</p>
          <div className="downloads-chip-row">
            <span className="downloads-chip downloads-chip-dim">TVOS</span>
            <span className="downloads-chip downloads-chip-dim">COMING SOON</span>
          </div>
          <div className="downloads-button downloads-button-disabled" aria-disabled="true">
            <div className="downloads-button-inner">
              <div className="downloads-button-icon"><span className="downloads-ios-mark"></span></div>
              <div className="downloads-button-copy">
                <span className="downloads-button-title">{copy.comingSoon}</span>
                <span className="downloads-button-subtitle">Apple TV edition</span>
              </div>
            </div>
          </div>
          <div className="downloads-mini"><span><i className="downloads-mini-ic">•</i>Apple TV</span><span><i className="downloads-mini-ic">•</i>tvOS</span></div>
        </article>
      </section>

      <section className="downloads-safety">
        <span>
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 2l8 3.5v5.5c0 4.5-3.4 8.6-8 10.5-4.6-1.9-8-6-8-10.5V5.5L12 2z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M8.5 11.5l2.5 2.5 4.5-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {copy.safeDownload}
        </span>
        <span>
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
            <path d="M8.5 12.5l2.5 2.5 4.5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {copy.noPermissions}
        </span>
        <span>
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M20 12a8 8 0 11-2.34-5.66M20 4v5h-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {copy.automaticUpdates}
        </span>
      </section>

      <SiteFooter language={language} />

      <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
        <defs>
          <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#F5E3B0" />
            <stop offset="1" stopColor="#C5A059" />
          </linearGradient>
        </defs>
      </svg>
    </main>
  );
}
