import { NextResponse } from "next/server";

export const runtime = "nodejs";

const TMDB_API_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p/w500";
const TMDB_BACKDROP_BASE_URL = "https://image.tmdb.org/t/p/original";
const TMDB_SITE_URL = "https://www.themoviedb.org";

type MediaType = "movie" | "tv";

type TmdbResult = {
  adult?: unknown;
  backdrop_path?: unknown;
  first_air_date?: unknown;
  id?: unknown;
  name?: unknown;
  poster_path?: unknown;
  release_date?: unknown;
  title?: unknown;
  vote_average?: unknown;
};

type TmdbResponse = {
  results?: unknown;
};

function referenceTitle(
  id: number,
  mediaType: MediaType,
  title: string,
  year: string,
  rating: number,
  posterPath: string,
  backdropPath: string,
) {
  return {
    id,
    backdropUrl: `${TMDB_BACKDROP_BASE_URL}${backdropPath}`,
    mediaType,
    posterUrl: `${TMDB_IMAGE_BASE_URL}${posterPath}`,
    rating,
    title,
    tmdbUrl: `${TMDB_SITE_URL}/search?query=${encodeURIComponent(title)}`,
    year,
  };
}

// Keeps the signed-in design complete in local review environments where a
// private TMDB bearer token is intentionally unavailable. Images and metadata
// remain attributed and link back to TMDB.
const referenceTrending = {
  movies: [
    referenceTitle(
      1,
      "movie",
      "كثيب",
      "2021",
      8.0,
      "/d5NXSklXo0qyIYkgV94XAgMIckC.jpg",
      "/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg",
    ),
    referenceTitle(
      2,
      "movie",
      "إنترستيلر",
      "2014",
      9.3,
      "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
      "/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
    ),
    referenceTitle(
      3,
      "movie",
      "أوبنهايمر",
      "2023",
      8.4,
      "/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg",
      "/fm6KqXt3MJOrOYAL6zM0h74uJjR.jpg",
    ),
    referenceTitle(
      4,
      "movie",
      "الباتمان",
      "2022",
      7.8,
      "/b0PlSFdDwbyK0cf5RxwDpaOJQvQ.jpg",
      "/5YqgzcRAt8sGBWc8A1ZLykdGjyQ.jpg",
    ),
    referenceTitle(
      5,
      "movie",
      "إنسبشن",
      "2010",
      8.8,
      "/9gk7adHYeDvHkCSEqAvQNLV5Uge.jpg",
      "/s3TBrRGB1iav7gFOCNx3H31MoES.jpg",
    ),
    referenceTitle(
      6,
      "movie",
      "فارس الظلام",
      "2008",
      9.0,
      "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
      "/nMKdUUepR0i5o0o1RjKbSgQNnjA.jpg",
    ),
    referenceTitle(
      7,
      "movie",
      "جوكر",
      "2019",
      8.2,
      "/udDclJoHjfjb8Ekgsd4FDteOkCU.jpg",
      "/n6bUvigpRFqSwmPp1m0YADdYRAy.jpg",
    ),
    referenceTitle(
      8,
      "movie",
      "ذا ماتريكس",
      "1999",
      8.2,
      "/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg",
      "/icmmSD4vTTDKOq2vvdulafOGw93.jpg",
    ),
    referenceTitle(
      9,
      "movie",
      "باراسايت",
      "2019",
      8.5,
      "/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg",
      "/TU9NIjwzjoKPwQHoHshkFcQUCG.jpg",
    ),
    referenceTitle(
      10,
      "movie",
      "ويبلاش",
      "2014",
      8.4,
      "/7fn624j5lj3xTme2SgiLCeuedmO.jpg",
      "/6bbZ6XyvgfjhQwbplnUh1LSj1ky.jpg",
    ),
    referenceTitle(
      11,
      "movie",
      "بليد رانر 2049",
      "2017",
      7.6,
      "/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg",
      "/ilRyazdMLwzobHzc0mkYUdvHUyU.jpg",
    ),
    referenceTitle(
      12,
      "movie",
      "أفنجرز: نهاية اللعبة",
      "2019",
      8.2,
      "/or06FN3Dka5tukK1e9sl16pB3iy.jpg",
      "/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg",
    ),
  ],
  tvShows: [
    referenceTitle(
      24,
      "tv",
      "بريكينغ باد",
      "2008",
      9.5,
      "/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg",
      "/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg",
    ),
    referenceTitle(
      25,
      "tv",
      "أشياء غريبة",
      "2016",
      8.7,
      "/uOOtwVbSr4QDjAGIifLDwpb2Pdl.jpg",
      "/uOOtwVbSr4QDjAGIifLDwpb2Pdl.jpg",
    ),
    referenceTitle(
      26,
      "tv",
      "بيت من ورق",
      "2017",
      8.2,
      "/MoEKaPFHABtA1xKoOteirGaHl1.jpg",
      "/MoEKaPFHABtA1xKoOteirGaHl1.jpg",
    ),
    referenceTitle(
      27,
      "tv",
      "لعبة الحبار",
      "2021",
      8.0,
      "/1QdXdRYfktUSONkl1oD5gc6Be0s.jpg",
      "/1QdXdRYfktUSONkl1oD5gc6Be0s.jpg",
    ),
    referenceTitle(
      28,
      "tv",
      "الأخير منّا",
      "2023",
      8.7,
      "/uKvVjHNqB5VmOrdxqAt2F7J78ED.jpg",
      "/aFU0IAbWyO2RgdY6fSBi2mAMrOb.jpg",
    ),
    referenceTitle(
      29,
      "tv",
      "الأفضل اتصل بسول",
      "2015",
      9.0,
      "/fC2HDm5t0kHl7mTm7jxMR31b7by.jpg",
      "/yC2TscmeobeHZ8ZR6RM9Y5c6AUG.jpg",
    ),
  ],
};

const englishReferenceTitles: Record<number, string> = {
  1: "Dune",
  2: "Interstellar",
  3: "Oppenheimer",
  4: "The Batman",
  5: "Inception",
  6: "The Dark Knight",
  7: "Joker",
  8: "The Matrix",
  9: "Parasite",
  10: "Whiplash",
  11: "Blade Runner 2049",
  12: "Avengers: Endgame",
  24: "Breaking Bad",
  25: "Stranger Things",
  26: "Money Heist",
  27: "Squid Game",
  28: "The Last of Us",
  29: "Better Call Saul",
};

function localizedReference(language: "ar-SA" | "en-US") {
  if (language === "ar-SA") return referenceTrending;
  const localize = (item: (typeof referenceTrending.movies)[number]) => {
    const title = englishReferenceTitles[item.id] ?? item.title;
    return {
      ...item,
      title,
      tmdbUrl: `${TMDB_SITE_URL}/search?query=${encodeURIComponent(title)}`,
    };
  };
  return {
    movies: referenceTrending.movies.map(localize),
    tvShows: referenceTrending.tvShows.map(localize),
  };
}

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeResult(result: TmdbResult, mediaType: MediaType) {
  const id =
    typeof result.id === "number" &&
    Number.isSafeInteger(result.id) &&
    result.id > 0
      ? result.id
      : null;
  const title = asString(mediaType === "movie" ? result.title : result.name);
  const date = asString(
    mediaType === "movie" ? result.release_date : result.first_air_date,
  );
  const posterPath = asString(result.poster_path);
  const backdropPath = asString(result.backdrop_path);
  const rating =
    typeof result.vote_average === "number" &&
    Number.isFinite(result.vote_average)
      ? Math.max(0, Math.min(10, result.vote_average))
      : 0;

  if (
    id === null ||
    !title ||
    result.adult === true ||
    !/^\/[A-Za-z0-9._-]+$/.test(posterPath)
  ) {
    return null;
  }

  return {
    id,
    backdropUrl: /^\/[A-Za-z0-9._-]+$/.test(backdropPath)
      ? `${TMDB_BACKDROP_BASE_URL}${backdropPath}`
      : `${TMDB_IMAGE_BASE_URL}${posterPath}`,
    mediaType,
    posterUrl: `${TMDB_IMAGE_BASE_URL}${posterPath}`,
    rating: Number(rating.toFixed(1)),
    title,
    tmdbUrl: `${TMDB_SITE_URL}/${mediaType}/${id}`,
    year: /^\d{4}/.test(date) ? date.slice(0, 4) : "",
  };
}

async function fetchTrending(
  mediaType: MediaType,
  token: string,
  language: "ar-SA" | "en-US",
) {
  const response = await fetch(
    `${TMDB_API_BASE_URL}/trending/${mediaType}/week?language=${language}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(8_000),
    },
  );

  if (!response.ok) {
    throw new Error(`TMDB request failed with status ${response.status}`);
  }

  const payload = (await response.json()) as TmdbResponse;
  if (!Array.isArray(payload.results)) return [];

  return payload.results
    .map((result) => normalizeResult(result as TmdbResult, mediaType))
    .filter((result) => result !== null)
    .slice(0, 10);
}

export async function GET(request: Request) {
  const requestedLanguage = new URL(request.url).searchParams.get("language");
  const language = requestedLanguage === "en" ? "en-US" : "ar-SA";
  const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
  if (!token) {
    return NextResponse.json(localizedReference(language), {
      headers: { "Cache-Control": "public, s-maxage=3600" },
    });
  }

  try {
    const [movies, tvShows] = await Promise.all([
      fetchTrending("movie", token, language),
      fetchTrending("tv", token, language),
    ]);

    return NextResponse.json(
      { movies, tvShows },
      {
        headers: {
          "Cache-Control":
            "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      },
    );
  } catch (error) {
    console.error("Unable to load TMDB trending content", error);
    return NextResponse.json(localizedReference(language), {
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=86400" },
    });
  }
}
