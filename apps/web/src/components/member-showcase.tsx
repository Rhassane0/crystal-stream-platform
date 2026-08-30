"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Language } from "@/components/site-chrome";

type Title = {
  id: number;
  backdropUrl: string;
  mediaType: "movie" | "tv";
  posterUrl: string;
  rating: number;
  title: string;
  tmdbUrl: string;
  year: string;
};

type Trending = { movies: Title[]; tvShows: Title[] };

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

function TitleRow({
  title,
  subtitle,
  items,
}: {
  title: string;
  subtitle?: string;
  items: Title[];
}) {
  return (
    <section className="member-row">
      <div className="member-row-heading">
        <i />
        <h2>{title}</h2>
        {subtitle && <small>{subtitle}</small>}
      </div>
      <div className="member-cards">
        {items.map((item, index) => (
          <a
            className="member-card"
            href={item.tmdbUrl}
            target="_blank"
            rel="noreferrer"
            key={`${item.mediaType}-${item.id}`}
          >
            <div>
              <Image
                src={item.posterUrl}
                alt={item.title}
                width={300}
                height={450}
                loading="lazy"
              />
              <span>{index + 1}</span>
              <b>
                <SolarIcon name="info-circle-bold" size={17} />
              </b>
            </div>
            <h3>{item.title}</h3>
            <p>
              <span>
                <SolarIcon name="star-bold" size={10} />{" "}
                {item.rating.toFixed(1)}
              </span>
              {item.year}
            </p>
          </a>
        ))}
      </div>
    </section>
  );
}

export function MemberShowcase({
  language,
  displayName,
}: {
  language: Language;
  displayName?: string | null;
}) {
  const [content, setContent] = useState<Trending | null>(null);
  const isArabic = language === "ar";

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/trending", { headers: { Accept: "application/json" } })
      .then((response) =>
        response.ok
          ? (response.json() as Promise<Trending>)
          : Promise.reject(new Error("Unavailable")),
      )
      .then((result) => {
        if (!cancelled) setContent(result);
      })
      .catch(() => {
        if (!cancelled) setContent(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const hero = content?.movies[0] ?? content?.tvShows[0];
  const mixed = content
    ? [...content.tvShows, ...content.movies.slice(3, 7)]
    : [];
  const greetingName = displayName?.trim();
  const rows = content
    ? [
        {
          title: isArabic
            ? `مختارات${greetingName ? ` لـ ${greetingName}` : " لك"}`
            : `Selected for ${greetingName || "you"}`,
          subtitle: isArabic ? "بيانات وصفية من TMDB" : "TMDB metadata",
          items: content.movies.slice(0, 6),
        },
        {
          title: isArabic ? "رائج الآن" : "Trending now",
          subtitle: isArabic
            ? "اختيارات سينمائية إضافية"
            : "More cinema selections",
          items: content.movies.slice(6, 12),
        },
        {
          title: isArabic ? "الأكثر مشاهدة اليوم" : "Popular today",
          subtitle: isArabic ? "أفلام ومسلسلات" : "Films and series",
          items: mixed,
        },
      ]
    : [];

  return (
    <section
      className="member-showcase"
      aria-label={
        isArabic
          ? "الواجهة السينمائية داخل الحساب"
          : "Member cinematic experience"
      }
    >
      <header
        className="member-hero"
        style={
          hero ? { backgroundImage: `url("${hero.backdropUrl}")` } : undefined
        }
      >
        <div className="member-hero-shade" />
        <div className="member-hero-inner">
          <div className="member-hero-copy">
            <div className="member-hero-badges">
              <span>
                <i />
                {isArabic ? "متوفر كبيانات الآن" : "Metadata available"}
              </span>
              <b>4K HDR</b>
              <b>DOLBY</b>
            </div>
            <h1>
              {hero?.title ??
                (isArabic
                  ? "تجربة كريستال السينمائية"
                  : "The Crystal cinematic experience")}
            </h1>
            <div className="member-hero-meta">
              <strong>★ {hero?.rating.toFixed(1) ?? "—"}</strong>
              {hero?.year && <span>{hero.year}</span>}
              <span>
                {hero?.mediaType === "tv"
                  ? isArabic
                    ? "مسلسل"
                    : "Series"
                  : isArabic
                    ? "فيلم"
                    : "Film"}
              </span>
              <span>TMDB</span>
            </div>
            <p>
              {isArabic
                ? "استكشف الصور والبيانات الوصفية داخل حسابك، ثم تابع اشتراكك وأجهزتك من نفس التجربة المصممة بأسلوب Crystal Stream."
                : "Explore reference imagery and metadata inside your account, then manage your subscription and devices from the same Crystal Stream experience."}
            </p>
            <div className="member-hero-actions">
              {hero && (
                <a
                  className="member-gold-button"
                  href={hero.tmdbUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <SolarIcon name="info-circle-linear" />
                  {isArabic ? "المزيد من المعلومات" : "More information"}
                </a>
              )}
              <Link className="member-ghost-button" href="/profile">
                <SolarIcon name="user-circle-linear" />
                {isArabic ? "ملفي الشخصي" : "My profile"}
              </Link>
              <Link
                className="member-icon-button"
                href="/subscriptions"
                aria-label={isArabic ? "الاشتراكات" : "Subscriptions"}
              >
                <SolarIcon name="ticket-sale-linear" />
              </Link>
            </div>
          </div>
          {hero && (
            <div className="member-hero-poster" aria-hidden>
              <Image
                src={hero.posterUrl}
                alt=""
                width={360}
                height={540}
                priority
              />
              <div>
                <Image src="/brand-logo.png" alt="" width={24} height={24} />
                <span>
                  <strong>{hero.title}</strong>
                  <small>★ {hero.rating.toFixed(1)} · TMDB</small>
                </span>
              </div>
            </div>
          )}
        </div>
      </header>
      <div className="member-library">
        {content ? (
          rows.map((row) => <TitleRow key={row.title} {...row} />)
        ) : (
          <div className="member-row member-row-loading">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
        )}
        <aside className="tmdb-member-note">
          <strong>TMDB</strong>
          <p>
            {isArabic
              ? "تعرض Crystal Stream بيانات وصفية وصوراً مرجعية من TMDB داخل الحساب فقط. هذا المنتج يستخدم TMDB API لكنه غير معتمد أو مصادق عليه من TMDB، ولا يعني ظهور عنوان أنه متاح للمشاهدة."
              : "Crystal Stream displays reference metadata and imagery from TMDB inside the account only. This product uses the TMDB API but is not endorsed or certified by TMDB, and a listed title is not a promise of availability."}
          </p>
          <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer">
            themoviedb.org
          </a>
        </aside>
      </div>
    </section>
  );
}
