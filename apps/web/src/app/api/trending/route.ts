import { NextResponse } from "next/server";

export const runtime = "nodejs";

const TMDB_API_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_IMAGE_BASE_URL = "https://image.tmdb.org/t/p/w500";
const TMDB_SITE_URL = "https://www.themoviedb.org";

type MediaType = "movie" | "tv";

type TmdbResult = {
  adult?: unknown;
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

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeResult(result: TmdbResult, mediaType: MediaType) {
  const id = typeof result.id === "number" && Number.isSafeInteger(result.id) && result.id > 0
    ? result.id
    : null;
  const title = asString(mediaType === "movie" ? result.title : result.name);
  const date = asString(mediaType === "movie" ? result.release_date : result.first_air_date);
  const posterPath = asString(result.poster_path);
  const rating = typeof result.vote_average === "number" && Number.isFinite(result.vote_average)
    ? Math.max(0, Math.min(10, result.vote_average))
    : 0;

  if (
    id === null
    || !title
    || result.adult === true
    || !/^\/[A-Za-z0-9._-]+$/.test(posterPath)
  ) {
    return null;
  }

  return {
    id,
    mediaType,
    posterUrl: `${TMDB_IMAGE_BASE_URL}${posterPath}`,
    rating: Number(rating.toFixed(1)),
    title,
    tmdbUrl: `${TMDB_SITE_URL}/${mediaType}/${id}`,
    year: /^\d{4}/.test(date) ? date.slice(0, 4) : "",
  };
}

async function fetchTrending(mediaType: MediaType, token: string) {
  const response = await fetch(
    `${TMDB_API_BASE_URL}/trending/${mediaType}/week?language=ar-SA`,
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

  const payload = await response.json() as TmdbResponse;
  if (!Array.isArray(payload.results)) return [];

  return payload.results
    .map((result) => normalizeResult(result as TmdbResult, mediaType))
    .filter((result) => result !== null)
    .slice(0, 10);
}

export async function GET() {
  const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
  if (!token) {
    return NextResponse.json(
      { error: "Trending content is temporarily unavailable." },
      { status: 503 },
    );
  }

  try {
    const [movies, tvShows] = await Promise.all([
      fetchTrending("movie", token),
      fetchTrending("tv", token),
    ]);

    return NextResponse.json(
      { movies, tvShows },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      },
    );
  } catch (error) {
    console.error("Unable to load TMDB trending content", error);
    return NextResponse.json(
      { error: "Trending content is temporarily unavailable." },
      { status: 502 },
    );
  }
}
