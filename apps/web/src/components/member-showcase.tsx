"use client";

import { useEffect, useRef, useState } from "react";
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

function LibraryIcon({
  name,
}: {
  name: "arrow-left" | "arrow-right" | "heart" | "info" | "play" | "star";
}) {
  if (name === "star")
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M12 2.5l2.6 5.7 6.2.7-4.6 4.2 1.2 6.1L12 16.2l-5.4 3-1.2-6.1L1 8.9l6.2-.7L12 2.5z" />
      </svg>
    );
  if (name === "play")
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M7 4.5v15l13-7.5L7 4.5z" fill="currentColor" />
      </svg>
    );
  if (name === "heart")
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M12 21s-7.5-4.6-9.5-9C1 8.5 3 5 6.5 5c2 0 3.7 1.2 5.5 3.5C13.8 6.2 15.5 5 17.5 5 21 5 23 8.5 21.5 12c-2 4.4-9.5 9-9.5 9z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    );
  if (name === "info")
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
        <path
          d="M12 11v5M12 7.5v.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  if (name === "arrow-right")
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M10 6l6 6-6 6"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M14 6l-6 6 6 6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MediaCard({
  item,
  rank,
  isArabic,
}: {
  item: Title;
  rank?: number;
  isArabic: boolean;
}) {
  const match = Math.min(99, Math.round(item.rating * 10));
  const card = (
    <article className="catalog-media-card">
      <div className="catalog-poster-wrap">
        <Image
          src={item.posterUrl}
          alt={item.title}
          width={342}
          height={513}
          loading="lazy"
          onLoad={(event) => event.currentTarget.classList.add("is-loaded")}
          onError={(event) => {
            event.currentTarget.src = "/brand-logo.png";
            event.currentTarget.classList.add("is-loaded", "is-fallback");
          }}
        />
        <span className="catalog-poster-shine" />
        <span className="catalog-poster-badge">
          {item.mediaType === "tv" ? "SERIES" : "MOVIE"}
        </span>
        <div className="catalog-poster-info">
          <div className="catalog-poster-rating">
            <span>
              {isArabic ? "تطابق" : "Match"} {match}%
            </span>
            <b>
              <LibraryIcon name="star" />
              {item.rating.toFixed(1)}
            </b>
          </div>
          <h3>{item.title}</h3>
          <p>
            {item.mediaType === "tv"
              ? isArabic
                ? "مسلسل"
                : "Series"
              : isArabic
                ? "فيلم"
                : "Movie"}{" "}
            • {item.year}
          </p>
          <div className="catalog-poster-actions">
            <a
              href={item.tmdbUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`TMDB: ${item.title}`}
            >
              <LibraryIcon name="play" />
            </a>
            <a
              className="outline"
              href={item.tmdbUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`${isArabic ? "معلومات" : "Information"} ${item.title}`}
            >
              <LibraryIcon name="heart" />
            </a>
            <a
              className="outline details"
              href={item.tmdbUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`${isArabic ? "تفاصيل" : "Details"} ${item.title}`}
            >
              <LibraryIcon name="info" />
            </a>
          </div>
        </div>
      </div>
      <div className="catalog-title">
        <h3>{item.title}</h3>
        <p>
          <span>
            <LibraryIcon name="star" />
            {item.rating.toFixed(1)}
          </span>
          <b>{item.year}</b>
        </p>
      </div>
    </article>
  );
  return rank ? (
    <div className="catalog-top-card">
      <span>{rank}</span>
      {card}
    </div>
  ) : (
    card
  );
}

function TitleRow({
  title,
  subtitle,
  items,
  topTen = false,
  isArabic,
}: {
  title: string;
  subtitle?: string;
  items: Title[];
  topTen?: boolean;
  isArabic: boolean;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const drag = useRef({ active: false, startX: 0, scrollLeft: 0 });

  const scroll = (direction: number) => {
    const row = rowRef.current;
    if (row)
      row.scrollBy({
        left: direction * row.clientWidth * 0.8,
        behavior: "smooth",
      });
  };

  return (
    <section className="catalog-row-wrap">
      <div className="catalog-section-heading">
        <div>
          <i />
          <h2>
            {title}
            {subtitle && <small>{subtitle}</small>}
          </h2>
        </div>
        <button type="button">
          {isArabic ? "عرض الكل" : "View all"}
          <LibraryIcon name="arrow-left" />
        </button>
      </div>
      <button
        className="catalog-row-arrow previous"
        type="button"
        onClick={() => scroll(1)}
        aria-label={isArabic ? "السابق" : "Previous"}
      >
        <LibraryIcon name="arrow-right" />
      </button>
      <button
        className="catalog-row-arrow next"
        type="button"
        onClick={() => scroll(-1)}
        aria-label={isArabic ? "التالي" : "Next"}
      >
        <LibraryIcon name="arrow-left" />
      </button>
      <div
        className="catalog-row"
        ref={rowRef}
        onPointerDown={(event) => {
          const row = rowRef.current;
          if (!row) return;
          drag.current = {
            active: true,
            startX: event.clientX,
            scrollLeft: row.scrollLeft,
          };
          row.setPointerCapture(event.pointerId);
          row.classList.add("dragging");
        }}
        onPointerMove={(event) => {
          const row = rowRef.current;
          if (row && drag.current.active)
            row.scrollLeft =
              drag.current.scrollLeft - (event.clientX - drag.current.startX);
        }}
        onPointerUp={(event) => {
          const row = rowRef.current;
          drag.current.active = false;
          row?.releasePointerCapture(event.pointerId);
          row?.classList.remove("dragging");
        }}
      >
        {items.map((item, index) => (
          <MediaCard
            item={item}
            rank={topTen ? index + 1 : undefined}
            isArabic={isArabic}
            key={`${item.mediaType}-${item.id}`}
          />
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
  const [contentState, setContentState] = useState<{
    language: Language;
    content: Trending;
  } | null>(null);
  const [category, setCategory] = useState<
    "all" | "movies" | "series" | "trending"
  >("all");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isArabic = language === "ar";
  const content =
    contentState?.language === language ? contentState.content : null;

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/trending?language=${language}`, {
      headers: { Accept: "application/json" },
    })
      .then((response) =>
        response.ok
          ? (response.json() as Promise<Trending>)
          : Promise.reject(new Error("Unavailable")),
      )
      .then((result) => {
        if (!cancelled) setContentState({ language, content: result });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [language]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    let frame = 0;
    let width = 0;
    let height = 0;
    const stars: Array<{
      x: number;
      y: number;
      r: number;
      o: number;
      tw: number;
      vy: number;
    }> = [];
    const gold: Array<{
      x: number;
      y: number;
      r: number;
      o: number;
      tw: number;
      vy: number;
      vx: number;
    }> = [];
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
      for (
        let index = 0;
        index < Math.floor((width * height) / 18000);
        index += 1
      ) {
        stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: Math.random() * 1.2 + 0.3,
          o: Math.random() * 0.45 + 0.1,
          tw: Math.random() * 0.02 + 0.005,
          vy: -(Math.random() * 0.035 + 0.006),
        });
      }
      for (let index = 0; index < Math.floor(width / 55); index += 1) {
        gold.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: Math.random() * 1.8 + 0.5,
          o: Math.random() * 0.35 + 0.08,
          tw: Math.random() * 0.015 + 0.004,
          vy: -(Math.random() * 0.22 + 0.08),
          vx: (Math.random() - 0.5) * 0.1,
        });
      }
    };
    const draw = () => {
      context.clearRect(0, 0, width, height);
      stars.forEach((star) => {
        star.o += star.tw;
        if (star.o > 0.6 || star.o < 0.05) star.tw = -star.tw;
        star.y += star.vy;
        if (star.y < -3) star.y = height + 3;
        context.fillStyle = `rgba(226,232,240,${star.o.toFixed(2)})`;
        context.beginPath();
        context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        context.fill();
      });
      gold.forEach((particle) => {
        particle.o += particle.tw;
        if (particle.o > 0.45 || particle.o < 0.05) particle.tw = -particle.tw;
        particle.y += particle.vy;
        particle.x += particle.vx;
        if (particle.y < -8) {
          particle.y = height + 8;
          particle.x = Math.random() * width;
        }
        const gradient = context.createRadialGradient(
          particle.x,
          particle.y,
          0,
          particle.x,
          particle.y,
          particle.r * 3,
        );
        gradient.addColorStop(0, `rgba(232,201,122,${particle.o.toFixed(2)})`);
        gradient.addColorStop(1, "transparent");
        context.fillStyle = gradient;
        context.beginPath();
        context.arc(particle.x, particle.y, particle.r * 3, 0, Math.PI * 2);
        context.fill();
      });
      frame = requestAnimationFrame(draw);
    };
    resize();
    draw();
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  const hero = content?.movies[0] ?? content?.tvShows[0];
  const mixed = content
    ? [...content.movies.slice(0, 5), ...content.tvShows.slice(0, 5)]
    : [];
  const greetingName = displayName?.trim();
  const rows = content
    ? [
        {
          title: isArabic ? "الأكثر مشاهدة" : "Most watched",
          subtitle: "TOP 10",
          items: mixed,
          topTen: true,
          category: "trending",
        },
        {
          title: isArabic ? "رائج الآن" : "Trending now",
          items: content.movies.slice(0, 8),
          category: "trending",
        },
        {
          title: isArabic
            ? `أفلام مختارة${greetingName ? ` لـ ${greetingName}` : ""}`
            : `Selected films${greetingName ? ` for ${greetingName}` : ""}`,
          items: content.movies.slice(4, 12),
          category: "movies",
        },
        {
          title: isArabic ? "مسلسلات" : "Series",
          items: content.tvShows.slice(0, 10),
          category: "series",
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
      <canvas
        ref={canvasRef}
        className="member-library-canvas"
        aria-hidden="true"
      />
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
        <div
          className="catalog-chips"
          aria-label={isArabic ? "تصنيفات المحتوى" : "Content categories"}
        >
          {(
            [
              ["all", isArabic ? "الكل" : "All"],
              ["movies", isArabic ? "أفلام" : "Movies"],
              ["series", isArabic ? "مسلسلات" : "Series"],
              ["trending", isArabic ? "رائج" : "Trending"],
            ] as const
          ).map(([value, label]) => (
            <button
              className={category === value ? "active" : ""}
              type="button"
              onClick={() => setCategory(value)}
              key={value}
            >
              {label}
            </button>
          ))}
        </div>
        {content ? (
          rows
            .filter((row) => category === "all" || row.category === category)
            .map((row) => (
              <TitleRow key={row.title} {...row} isArabic={isArabic} />
            ))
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
