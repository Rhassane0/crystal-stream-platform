import { fixtureCatalog } from "./fixtures.ts";
import {
  itemKey,
  packageName,
  httpUrl,
  safeArtwork,
  performanceProfile,
  mergeItems,
  cleartextProvider,
} from "./domain.ts";
import type {
  Item,
  Kind,
  Catalog,
  Category,
  SavedSession,
  Episode,
  Programme,
  SeriesInfo,
  Provider,
} from "./domain.ts";
import {
  ManagedClient,
  PersonalClient,
  HttpError,
  publicItems,
} from "./services.ts";
import { makeSecureStore, registerKeys, moveFocus } from "./platform.ts";
import { PlayerController } from "./player.ts";
import { CatalogDiskCache, IndexedRecordStore } from "./cache.ts";
import { startCodec } from "./codec.ts";
import { BrowserHls } from "./browser-media.ts";
import { ArtworkLoader, artworkUrl } from "./artwork.ts";
declare const __NOVA_CONFIG__: Record<string, string>;
type Screen =
  | "connect"
  | "home"
  | "search"
  | "live"
  | "vod"
  | "series"
  | "favorites"
  | "settings";
type Preferences = {
  language: "ar" | "en";
  performance: "auto" | "lite" | "full";
  reduced: boolean;
  favorites: string[];
  history: string[];
  resume: Record<string, number>;
  /** Known running time (ms) of resumable titles, for progress bars. */
  lengths: Record<string, number>;
};
const app = document.getElementById("app")!,
  canvas = document.getElementById("canvas")!;
const images = new ArtworkLoader();
const preview =
  typeof window.tizen === "undefined" &&
  new URLSearchParams(location.search).get("preview") === "1";
const defaults: Preferences = {
  language: "ar",
  performance: "auto",
  reduced: false,
  favorites: [],
  history: [],
  resume: {},
  lengths: {},
};
let preferences: Preferences;
try {
  preferences = {
    ...defaults,
    ...JSON.parse(localStorage.getItem("nova-tv-preferences") || "{}"),
  };
} catch {
  preferences = defaults;
}
if (!["ar", "en"].includes(preferences.language)) preferences.language = "ar";
let secure = makeSecureStore(),
  saved =
    localStorage.getItem("nova-tv-forgotten") === "1"
      ? undefined
      : secure.get<SavedSession>("nova-session");
startCodec();
const disk = new CatalogDiskCache(
  secure,
  typeof indexedDB === "undefined" ? undefined : new IndexedRecordStore(),
  profile().cachePages,
  (profile().lite ? 12 : 24) * 1024 * 1024,
);
let installationId = localStorage.getItem("nova-tv-installation");
function uuid() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return (
    h.slice(0, 8) +
    "-" +
    h.slice(8, 12) +
    "-" +
    h.slice(12, 16) +
    "-" +
    h.slice(16, 20) +
    "-" +
    h.slice(20)
  );
}
if (!installationId) {
  installationId = uuid();
  localStorage.setItem("nova-tv-installation", installationId);
}
const config = __NOVA_CONFIG__;
let managed: ManagedClient | undefined;
if (
  config.CRYSTAL_API_URL &&
  config.CRYSTAL_SUPABASE_URL &&
  config.CRYSTAL_SUPABASE_PUBLISHABLE_KEY
)
  managed = new ManagedClient(
    config.CRYSTAL_API_URL,
    config.CRYSTAL_SUPABASE_URL,
    config.CRYSTAL_SUPABASE_PUBLISHABLE_KEY,
    installationId,
  );
let personal: PersonalClient | undefined;
let catalog: Catalog | undefined = preview
  ? fixtureCatalog(preferences.language === "ar")
  : undefined;
let screen: Screen = preview ? "home" : "connect",
  selectedCategory: Category | undefined,
  seriesItem: Item | undefined;
let seriesInfo: SeriesInfo | undefined;
/** Titles Home shows (rows and hero). Set by the library load and its
    warm-ups only, so Home does not change while the viewer browses. */
let homeItems: Item[] = catalog?.items.slice(0, 300) || [];
let homeTouched = false;
let movieItem: Item | undefined,
  movieInfo: SeriesInfo | undefined,
  /** Focus to return to when leaving a series/movie details screen. */
  detailReturn = "",
  openDirect = false;
let episodes: Episode[] = [],
  programmes: Programme[] = [],
  fullscreen = false,
  busy = false,
  error = "",
  searchQuery = "",
  searchItems: Item[] = [];
let episodeSeason = 1,
  episodeWindow = 0,
  savedItems: Item[] = [],
  searchBusy = false,
  searchRun = 0;
const categoryCovers = new Map<string, string>();
let controlsTimer: ReturnType<typeof setTimeout> | undefined;
function showControls() {
  app.querySelector(".full-player")?.classList.remove("controls-hidden");
  if (controlsTimer) clearTimeout(controlsTimer);
  controlsTimer = undefined;
  if (fullscreen && player.state === "playing")
    controlsTimer = setTimeout(() => {
      controlsTimer = undefined;
      if (
        fullscreen &&
        player.state === "playing" &&
        !app.querySelector(".modal")
      )
        app.querySelector(".full-player")?.classList.add("controls-hidden");
    }, 4000);
}
let hasMore = false,
  offset = 0,
  pageWindow = 0,
  pageItems: Item[] = [],
  focusKey = "",
  heroItem: Item | undefined,
  heroIndex = 0,
  connectionTab = "managed";
const packageWindows = new Map<Screen, number>();
const primeRequests = new Set<string>();
let primeSlots = 0;
/** True while Home loads its playlist rows; the cover backlog waits. */
let homeWarming = false;
/** Every cover fetched this session, including ones not written to storage
    (cleared with the account). */
const primedCovers = new Map<string, string>();
let generation = 0,
  sessionEpoch = 0,
  heartbeatTimer: ReturnType<typeof setTimeout> | undefined,
  refreshTimer: ReturnType<typeof setTimeout> | undefined;
let searchTimer: ReturnType<typeof setTimeout> | undefined,
  heroTimer: ReturnType<typeof setTimeout> | undefined;
let scope = preview ? "preview" : "",
  trackingId = "",
  lastWatchTime = Date.now(),
  watchedSeconds = 0,
  reportedStart = false,
  playbackStarted = 0,
  performanceReported = false;
const navigationMemory = new Map<
  string,
  {
    category?: Category;
    offset: number;
    hasMore: boolean;
    pageWindow: number;
    pageItems: Item[];
    focus: string;
    scroll: number;
  }
>();
const ar = () => preferences.language === "ar";
const t = (arabic: string, english: string) => (ar() ? arabic : english);
const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
/** Artwork URLs may be kept in plain storage only when they carry no
    provider credentials (stream URLs never are: see publicItems). */
function storableArt(url?: string): string | undefined {
  const safe = safeArtwork(url);
  if (!safe) return undefined;
  const provider =
    personal?.provider || (saved?.mode === "personal" ? saved.provider : undefined);
  if (provider?.type === "xtream") {
    if (
      (provider.username && safe.indexOf(provider.username) >= 0) ||
      (provider.password && safe.indexOf(provider.password) >= 0)
    )
      return undefined;
  }
  if (provider?.type === "m3u") {
    const own = new URL(provider.url);
    if (own.search && safe.indexOf(own.search.slice(1)) >= 0) return undefined;
  }
  return safe;
}
function persist() {
  const retainedKeys = new Set(
    preferences.favorites.concat(preferences.history),
  );
  preferences.lengths = preferences.lengths || {};
  for (const key of Object.keys(preferences.lengths))
    if (!preferences.resume[key]) delete preferences.lengths[key];
  for (const key of Object.keys(preferences.resume))
    if (!retainedKeys.has(key)) delete preferences.resume[key];
  localStorage.setItem("nova-tv-preferences", JSON.stringify(preferences));
  if (scope)
    localStorage.setItem(
      "nova-tv-state:" + scope,
      JSON.stringify({
        favorites: preferences.favorites,
        history: preferences.history,
        resume: preferences.resume,
        lengths: preferences.lengths,
      }),
    );
  if (scope) {
    const keys = new Set(preferences.favorites.concat(preferences.history));
    savedItems = mergeItems(
      savedItems,
      [
        ...(catalog?.items || []),
        ...Object.values(catalog?.rails || {}).reduce<Item[]>(
          (a, b) => a.concat(b || []),
          [],
        ),
        ...(player?.item ? [player.item] : []),
      ],
      1800,
    ).filter((item) => keys.has(itemKey(item)));
    localStorage.setItem(
      "nova-tv-library:" + scope,
      JSON.stringify(publicItems(savedItems)),
    );
    const logos: Record<string, string> = {};
    for (const item of savedItems) {
      const url = storableArt(item.logoUrl);
      if (url) logos[itemKey(item)] = url;
    }
    try {
      localStorage.setItem("nova-tv-logos:" + scope, JSON.stringify(logos));
    } catch {}
  }
}
function selectScope(next: string) {
  scope = next;
  primedCovers.clear();
  loadCovers();
  loadHeroArt();
  loadPosterFix();
  let state: Partial<Preferences> = {};
  try {
    state = JSON.parse(localStorage.getItem("nova-tv-state:" + scope) || "{}");
  } catch {}
  preferences.favorites = state.favorites || [];
  preferences.history = state.history || [];
  preferences.resume = state.resume || {};
  preferences.lengths = state.lengths || {};
  try {
    const logos: Record<string, string> = JSON.parse(
      localStorage.getItem("nova-tv-logos:" + scope) || "{}",
    );
    savedItems = publicItems(
      JSON.parse(localStorage.getItem("nova-tv-library:" + scope) || "[]"),
    )
      .slice(-600)
      .map((item) => {
        const logo = safeArtwork(logos[itemKey(item)]);
        return logo ? { ...item, logoUrl: logo } : item;
      });
  } catch {
    savedItems = [];
  }
  persist();
}
async function providerScope(value: unknown) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return (
    "provider:" +
    Array.from(new Uint8Array(bytes), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("")
  );
}
function profile() {
  let version = "";
  try {
    version = String(
      window.tizen?.systeminfo?.getCapability(
        "http://tizen.org/feature/platform.version",
      ) || "",
    );
  } catch {}
  return performanceProfile(version, preferences.performance);
}
function notify(message: string) {
  const toast = document.getElementById("toast")!;
  toast.textContent = message;
  toast.classList.add("visible");
  setTimeout(() => toast.classList.remove("visible"), 4500);
}
function friendly(cause: unknown) {
  if (cause instanceof HttpError) {
    if (cause.status === 409)
      return t(
        "وصلت إلى الحد الأقصى للأجهزة. أدر أجهزتك من حسابك.",
        "Device limit reached. Manage devices from your account.",
      );
    if (cause.status === 404)
      return t(
        "تحتاج إلى اشتراك نوفا نشط.",
        "An active Nova subscription is required.",
      );
    if (cause.status === 401 || cause.status === 403)
      return t(
        "تم رفض الاتصال. تحقق من صلاحية الحساب أو المصدر.",
        "Connection rejected. Check account or provider validity.",
      );
    // Cloudflare 52x: the provider's own server is not answering.
    if (cause.status >= 520 && cause.status <= 530)
      return t(
        "خادم مزوّد IPTV لا يستجيب من شبكتك الآن (HTTP " + cause.status + "). المشكلة لدى المزوّد وليست في التطبيق: تأكد أن الرابط يبدأ بـ http:// كما أعطاك المزوّد، أو جرّب شبكة أخرى، أو تواصل مع مزوّدك.",
        "Your IPTV provider's server isn't answering from your network right now (HTTP " + cause.status + "). This is on the provider's side, not the app: check the link starts with http:// as your provider gave it, try another network, or contact your provider.",
      );
  }
  return t(
    "تعذر إكمال الطلب. تحقق من الشبكة أو توافق المصدر وحاول مجدداً.",
    "Request failed. Check network or provider compatibility and retry.",
  );
}
function allItems() {
  return mergeItems(
    mergeItems(savedItems, catalog?.items || [], 1800),
    Object.values(catalog?.rails || {}).reduce<Item[]>(
      (result, rail) => result.concat(rail || []),
      [],
    ),
    1200,
  );
}
function rememberNavigation() {
  const content = app.querySelector<HTMLElement>(".content");
  navigationMemory.set(screen, {
    category: selectedCategory,
    offset,
    hasMore,
    pageWindow,
    pageItems,
    focus: (document.activeElement as HTMLElement)?.dataset.focus || focusKey,
    scroll: content?.scrollTop || 0,
  });
}
function navigate(next: Screen) {
  rememberNavigation();
  generation++;
  searchRun++;
  searchBusy = false;
  if (searchTimer) clearTimeout(searchTimer);
  busy = false;
  screen = next;
  seriesItem = undefined;
  movieItem = undefined;
  fullscreen = false;
  error = "";
  const memory = navigationMemory.get(next);
  selectedCategory = memory?.category;
  offset = memory?.offset || 0;
  hasMore = memory?.hasMore || false;
  focusKey = memory?.focus?.startsWith("nav:")
    ? "content-entry"
    : memory?.focus || "content-entry";
  pageWindow = memory?.pageWindow || 0;
  pageItems = memory?.pageItems || [];
  if (!selectedCategory && player.item?.kind === "live") {
    checkpoint();
    player.stop();
  }
  render();
  const content = app.querySelector<HTMLElement>(".content");
  if (content && memory) content.scrollTop = memory.scroll;
}
/* ------------------------------------------------------------------ views
   Android TV design (apps/android/tv, 960×540dp) at 2× on the 1920×1080
   canvas. Markup only: every data-action/data-focus/id is part of the
   navigation and playback contract below. */
function brand() {
  return '<div class="brand"><img src="assets/icon.png" alt=""><b dir="ltr">+Nova</b></div>';
}
// Material icons (filled, 24×24) plus the Android TV nav drawables.
const iconPaths: Record<string, string> = {
  home: "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z",
  search:
    "M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
  live: "M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v10h16V6H4zm6 2.5 4.5 2.5-4.5 2.5V8.5zM8 20h8v1.5H8V20z",
  vod: "M3.6 9.5 2.9 6l16.7-3.1.7 3.5L3.6 9.5zm.8-1.3 2-.4-1.6-2.3-2 .4 1.6 2.3zm4.2-.8 2-.4L9 4.7l-2 .4 1.6 2.3zm4.2-.8 2-.4-1.6-2.3-2 .4 1.6 2.3zm4.2-.8 1.9-.4-1.6-2.2-1.9.4L17 5.8zM3.5 10.5h17v9A1.5 1.5 0 0 1 19 21H5a1.5 1.5 0 0 1-1.5-1.5v-9zM5 12v7.5h14V12H5z",
  series:
    "m8.3 2.9 1.2-1 2.5 3 2.5-3 1.2 1-2.9 3.6h6.7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4.5a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2h6.7L8.3 2.9zM4.5 8.5v10h15v-10h-15zm5.5 2 4.5 3-4.5 3v-6z",
  favorites:
    "M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z",
  star: "M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z",
  settings:
    "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z",
  play: "M8 5v14l11-7z",
  pause: "M6 19h4V5H6v14zm8-14v14h4V5h-4z",
  back: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
  next: "M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z",
  info: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z",
  refresh:
    "M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z",
  logout:
    "M10.09 15.59 11.5 17l5-5-5-5-1.41 1.41L12.67 11H3v2h9.67l-2.58 2.59zM19 3H5a2 2 0 0 0-2 2v4h2V5h14v14H5v-4H3v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z",
  rewind:
    "M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z",
  forward:
    "M18 13a6 6 0 1 1-6-6v4l5-5-5-5v4a8 8 0 1 0 8 8h-2z",
  previous: "M6 6h2v12H6zm3.5 6 8.5 6V6z",
  skip: "M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z",
  subtitles:
    "M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zM4 12h4v2H4v-2zm10 6H4v-2h10v2zm6 0h-4v-2h4v2zm0-4H10v-2h10v2z",
  aspect:
    "M19 12h-2v3h-3v2h5v-5zM7 9h3V7H5v5h2V9zm14-6H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16.01H3V4.99h18v14.02z",
  stop: "M6 6h12v12H6z",
  volume:
    "M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z",
  muted:
    "M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z",
  warning: "M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z",
  expand:
    "M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z",
};
function icon(name: string, className = "") {
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true"' +
    (className ? ' class="' + className + '"' : "") +
    '><path d="' +
    (iconPaths[name] || iconPaths.home) +
    '"/></svg>'
  );
}
function clock() {
  const now = new Date();
  return now.getHours() + ":" + ("0" + now.getMinutes()).slice(-2);
}
setInterval(() => {
  const element = document.getElementById("clock");
  if (element && element.textContent !== clock()) element.textContent = clock();
}, 15000);
function sidebar() {
  const entries: [Screen, string, string][] = [
    ["search", t("بحث", "Search"), "search"],
    ["home", t("الرئيسية", "Home"), "home"],
    ["live", t("البث المباشر", "Live TV"), "live"],
    ["vod", t("الأفلام", "Movies"), "vod"],
    ["series", t("المسلسلات", "Series"), "series"],
    ["favorites", t("قائمتي", "My List"), "star"],
  ];
  const entry = ([key, label, glyph]: [Screen, string, string]) =>
    '<button data-action="navigate" data-value="' +
    key +
    '" data-focus="nav:' +
    key +
    '" class="nav-item' +
    (key === screen ? " selected" : "") +
    '"><span class="nav-icon">' +
    icon(glyph) +
    '</span><span class="nav-label">' +
    label +
    "</span></button>";
  return (
    '<div class="clock" id="clock" dir="ltr">' +
    clock() +
    "</div>" +
    '<nav class="sidebar" aria-label="' +
    t("التنقل", "Navigation") +
    '">' +
    brand() +
    '<div class="nav-stack">' +
    entries.map(entry).join("") +
    "</div>" +
    entry(["settings", t("الإعدادات", "Settings"), "settings"]) +
    "</nav>"
  );
}
function button(
  label: string,
  action: string,
  value = "",
  className = "pill",
  focus = action + ":" + value,
  extra = "",
) {
  return (
    '<button class="' +
    className +
    '" data-action="' +
    action +
    '" data-value="' +
    escape(value) +
    '" data-focus="' +
    escape(focus) +
    '"' +
    extra +
    ">" +
    label +
    "</button>"
  );
}
/** Round icon button; `secondary` keeps it out of the initial-focus choice. */
function iconButton(
  glyph: string,
  label: string,
  action: string,
  value = "",
  className = "",
  secondary = false,
) {
  return button(
    icon(glyph, glyph === "back" ? "flip-rtl" : ""),
    action,
    value,
    "icon-btn" + (className ? " " + className : ""),
    action + ":" + value,
    ' aria-label="' + escape(label) + '"' + (secondary ? " data-secondary" : ""),
  );
}
function labelled(glyph: string, text: string) {
  return icon(glyph) + "<span>" + text + "</span>";
}
function artwork(
  url: string | undefined,
  alt = "",
  hero = false,
  wide = false,
) {
  const safe = artworkUrl(url, profile().lite, hero, wide);
  return safe && !preferences.reduced
    ? '<img decoding="async" data-src="' +
        escape(safe) +
        '" alt="' +
        escape(alt) +
        '">'
    : "";
}
/** Stable per-item tint for missing artwork (TvDesign.tintFor). */
function tint(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++)
    hash = (hash * 31 + id.charCodeAt(i)) & 0x7fffffff;
  return "tint-" + (hash % 6);
}
function monogram(title: string) {
  return (
    '<span class="monogram">' +
    escape((Array.from(title.trim())[0] || "+").toUpperCase()) +
    "</span>"
  );
}
function quality(title: string) {
  const upper = title.toUpperCase();
  return /\b(4K|UHD)\b/.test(upper)
    ? "4K"
    : /\b(FHD|1080P?)\b/.test(upper)
      ? "FHD"
      : /\b(HEVC|H\.?265)\b/.test(upper)
        ? "HEVC"
        : /\bHD\b/.test(upper)
          ? "HD"
          : "";
}
function kindLabel(kind: Kind) {
  return kind === "live"
    ? t("مباشر", "LIVE")
    : kind === "series"
      ? t("مسلسل", "SERIES")
      : t("فيلم", "MOVIE");
}
function chip(text: string, gold = false) {
  return text
    ? '<span class="chip' + (gold ? " gold" : "") + '">' + escape(text) + "</span>"
    : "";
}
function liveBadge() {
  return '<span class="live-badge"><i></i>' + t("مباشر", "LIVE") + "</span>";
}
function card(item: Item) {
  if (needsRepair(item)) queueRepair(itemKey(item));
  const key = itemKey(item),
    favorite = preferences.favorites.includes(key),
    live = item.kind === "live",
    tag = quality(item.title);
  return (
    '<button class="card' +
    (live ? " wide" : "") +
    '" data-action="open" data-value="' +
    escape(key) +
    '" data-focus="item:' +
    escape(key) +
    '"><div class="cover ' +
    tint(key) +
    (live ? " logo" : "") +
    '">' +
    monogram(item.title) +
    artwork(coverOf(item)) +
    '<span class="scrim"></span>' +
    (preferences.resume[key] && preferences.lengths[key]
      ? '<span class="episode-progress"><i style="width:' +
        Math.min(100, (preferences.resume[key] / preferences.lengths[key]) * 100).toFixed(1) +
        '%"></i></span>'
      : "") +
    (tag
      ? '<span class="quality' + (tag === "4K" ? " gold" : "") + '">' + tag + "</span>"
      : "") +
    (favorite ? '<span class="heart">' + icon("star") + "</span>" : "") +
    (live
      ? liveBadge()
      : item.year
        ? '<span class="year">' + escape(item.year) + "</span>"
        : "") +
    '</div><span class="card-title">' +
    escape(item.title) +
    "</span></button>"
  );
}
function rail(label: string, items: Item[], extra = "", id = label) {
  // Titles without usable artwork never reach a rail (channels keep a logo tile).
  items = items.filter((x) => x.kind === "live" || hasArt(x));
  return items.length
    ? '<section class="rail" data-rail="' +
        escape(id) +
        '"><h2 class="section-title">' +
        escape(label) +
        '</h2><div class="rail-items">' +
        items.slice(0, 12).map(card).join("") +
        extra +
        "</div></section>"
    : "";
}
function home() {
  return (
    '<div class="content home"><section class="hero" id="hero">' +
    heroMarkup() +
    '</section><div class="home-rails">' +
    homeRails() +
    "</div></div>"
  );
}
/** At most two titles per package and five of a kind among the first eight,
    like the account's server-side rails (content-discovery diversify). */
function diversify(items: Item[]) {
  const selected: Item[] = [],
    deferred: Item[] = [];
  const perCategory = new Map<string, number>(),
    perKind = new Map<string, number>();
  for (const item of items) {
    const category = item.categoryId || "";
    const inCategory = perCategory.get(category) || 0,
      ofKind = perKind.get(item.kind) || 0;
    if (inCategory >= 2 || (selected.length < 8 && ofKind >= 5)) {
      deferred.push(item);
      continue;
    }
    selected.push(item);
    perCategory.set(category, inCategory + 1);
    perKind.set(item.kind, ofKind + 1);
  }
  return selected.concat(deferred);
}
/** Xtream / M3U have no server rails: build the account's rows on the device
    from the titles Home warmed (rating, date added, the viewer's own
    packages). Deterministic, so a refresh with the same titles is a no-op.
    Titles used here are removed from `pool`, so Movies/Series below carry
    the rest. */
function playlistRails(pool: Item[]) {
  const used = new Set<Item>();
  const take = (list: Item[], count = 12) => {
    const picked = list.filter((x) => !used.has(x) && hasArt(x)).slice(0, count);
    for (const x of picked) used.add(x);
    return picked;
  };
  const titles = pool.filter((x) => x.kind !== "live");
  const byRating = titles
    .slice()
    .sort((a, b) => (b.rating || 0) - (a.rating || 0) || Number(b.year || 0) - Number(a.year || 0));
  const trending = take(diversify(byRating));
  // Packages the viewer watches or saved come first in their picks.
  const mine = new Set<string>();
  for (const key of preferences.history.concat(preferences.favorites)) {
    const item = allItems().find((x) => itemKey(x) === key);
    if (item?.categoryId) mine.add(item.kind + ":" + item.categoryId);
  }
  const recommended = take(
    diversify(
      byRating
        .filter((x) => mine.has(x.kind + ":" + x.categoryId))
        .concat(byRating.filter((x) => !mine.has(x.kind + ":" + x.categoryId))),
    ),
  );
  const latest = take(
    titles
      .slice()
      .sort((a, b) => (b.added || 0) - (a.added || 0) || Number(b.year || 0) - Number(a.year || 0)),
  );
  const watchedLive = preferences.history
    .map((key) => pool.find((x) => x.kind === "live" && itemKey(x) === key))
    .filter((x): x is Item => !!x);
  const popularLive = take(
    watchedLive.concat(pool.filter((x) => x.kind === "live" && !watchedLive.includes(x))),
  );
  for (let i = pool.length - 1; i >= 0; i--) if (used.has(pool[i])) pool.splice(i, 1);
  return { trending, recommended, latest, popularLive };
}
/** Last Home rails markup, so an unchanged background refresh is a no-op. */
let railsMarkup = "";
function homeRails() {
  railsMarkup = homeRailsMarkup();
  return railsMarkup;
}
function homeRailsMarkup() {
  // Continue watching / My List resolve saved keys against everything known;
  // the browsing rows use Home's own stable list.
  const items = allItems();
  const pool = (homeItems.length ? homeItems : items).slice();
  const recent = preferences.history
    .map((key) => items.find((x) => itemKey(x) === key))
    .filter(
      (x): x is Item =>
        !!x && x.kind !== "live" && (preferences.resume[itemKey(x)] || 0) > 0,
    );
  const rails = catalog?.rails || playlistRails(pool);
  const categories = catalog?.categories || [];
  const body =
    rail(t("متابعة المشاهدة", "Continue watching"), recent).replace(
      /<button class="card/g,
      '<button data-direct class="card',
    ) +
    rail(t("الأكثر رواجاً", "Trending now"), rails?.trending || []) +
    rail(t("مختار لك", "Top picks for you"), rails?.recommended || []) +
    rail(t("جديد هذا الأسبوع", "New this week"), rails?.latest || []) +
    rail(
      t("قائمتي", "My List"),
      items.filter((x) => preferences.favorites.includes(itemKey(x))),
    ) +
    rail(
      t("الأكثر مشاهدة مباشرة", "Most watched live"),
      rails?.popularLive || [],
    ) +
    rail(
      t("أفلام", "Movies"),
      pool.filter((x) => x.kind === "vod"),
    ) +
    rail(
      t("مسلسلات", "Series"),
      pool.filter((x) => x.kind === "series"),
    ) +
    (rails?.popularLive?.length
      ? ""
      : rail(
          t("قنوات مباشرة", "Live channels"),
          pool.filter((x) => x.kind === "live"),
        ));
  return (
    body +
    (categories.length
      ? '<section class="rail" data-rail="packages"><h2 class="section-title">' +
        t("استكشف الحزم", "Explore packages") +
        '</h2><div class="rail-items">' +
        categories.slice(0, 12).map(categoryCard).join("") +
        "</div></section>"
      : "") +
    (!body && !categories.length
      ? empty(
          t(
            "افتح حزمة من البث المباشر أو الأفلام أو المسلسلات لتظهر عناوينها هنا.",
            "Open a package from Live TV, Movies or Series and its titles will appear here.",
          ),
        )
      : "")
  );
}
/** Rails and scroll positions keyed by rail, so a re-render keeps the viewer
    exactly where they were (a title can sit in several rails). */
function captureView() {
  const active = document.activeElement as HTMLElement | null;
  const rails: Record<string, number> = {};
  for (const element of Array.from(
    app.querySelectorAll<HTMLElement>("[data-rail]"),
  ))
    rails[element.dataset.rail!] =
      element.querySelector<HTMLElement>(".rail-items")?.scrollLeft || 0;
  return {
    rails,
    top: app.querySelector<HTMLElement>(".content")?.scrollTop || 0,
    rail: active?.closest<HTMLElement>("[data-rail]")?.dataset.rail,
    focus: active?.dataset.focus,
    index:
      active?.parentElement && active.closest(".rail-items")
        ? Array.prototype.indexOf.call(active.parentElement.children, active)
        : -1,
  };
}
function restoreRails(view: ReturnType<typeof captureView>) {
  for (const element of Array.from(
    app.querySelectorAll<HTMLElement>("[data-rail]"),
  )) {
    const list = element.querySelector<HTMLElement>(".rail-items");
    if (list && view.rails[element.dataset.rail!]) {
      list.style.scrollBehavior = "auto";
      list.scrollLeft = view.rails[element.dataset.rail!];
      list.style.scrollBehavior = "";
    }
  }
}
function railTarget(view: ReturnType<typeof captureView>) {
  if (!view.rail) return undefined;
  const rail = Array.from(app.querySelectorAll<HTMLElement>("[data-rail]")).find(
    (x) => x.dataset.rail === view.rail,
  );
  const cards = rail
    ? Array.from(rail.querySelectorAll<HTMLElement>(".rail-items > *"))
    : [];
  return (
    cards.find((x) => x.dataset.focus === view.focus) ||
    cards[Math.min(view.index, cards.length - 1)]
  );
}
/** Background warm-ups update Home's rails in place: no full re-render, no
    focus or scroll jump while the viewer is browsing. */
function refreshHome() {
  const rails = app.querySelector<HTMLElement>(".home-rails");
  if (screen !== "home" || fullscreen || seriesItem || movieItem || !rails) return;
  const previous = railsMarkup;
  const markup = homeRails();
  if (markup === previous) {
    updateHero();
    schedulePrime();
    return;
  }
  const view = captureView();
  const inRails = rails.contains(document.activeElement);
  rails.innerHTML = markup;
  restoreRails(view);
  if (inRails)
    focusInPlace(railTarget(view) || rails.querySelector<HTMLElement>("button"));
  const content = app.querySelector<HTMLElement>(".content");
  if (content) content.scrollTop = view.top;
  updateHero();
  images.refresh(app);
  schedulePrime();
}
/** Artwork URLs that failed to load this session: their titles leave Home. */
const brokenArt = new Set<string>();
let artCleanup: ReturnType<typeof setTimeout> | undefined;
/* Poster repair. Some list rows carry no image (or a dead one) while the
   title's details record has a poster: look it up in the background (two at a
   time, background requests paused during playback), swap it into the card in
   place, and remember it per account, including "none". */
let posterFix: Record<string, string> = {};
const repairQueue: string[] = [];
let repairing = 0;
function loadPosterFix() {
  try {
    posterFix = JSON.parse(localStorage.getItem("nova-tv-posters:" + scope) || "{}");
  } catch {
    posterFix = {};
  }
}
function rememberPoster(key: string, url: string) {
  posterFix[key] = storableArt(url) || "";
  const keys = Object.keys(posterFix);
  if (keys.length > 800) delete posterFix[keys[0]];
  try {
    localStorage.setItem("nova-tv-posters:" + scope, JSON.stringify(posterFix));
  } catch {}
}
function coverOf(item: Item) {
  return posterFix[itemKey(item)] || item.logoUrl;
}
function needsRepair(item: Item) {
  // Light mode (older TVs) skips the extra details requests.
  if (item.kind === "live" || !personal || preview || preferences.reduced || profile().lite)
    return false;
  const key = itemKey(item);
  if (key in posterFix) return false;
  const url = artworkUrl(item.logoUrl, profile().lite);
  return !url || brokenArt.has(url);
}
function queueRepair(key: string) {
  if (repairQueue.indexOf(key) < 0) repairQueue.push(key);
  setTimeout(pumpRepairs, 0);
}
function pumpRepairs() {
  while (repairing < 2 && repairQueue.length && personal && !player.item) {
    const key = repairQueue.shift()!;
    const item = allItems().find((x) => itemKey(x) === key);
    if (!item || !needsRepair(item)) continue;
    repairing++;
    const owner = scope;
    (item.kind === "vod"
      ? personal.vodInfo(item.id, false)
      : personal.seriesInfo(item.id)
    )
      .then((info) => {
        if (owner !== scope) return;
        rememberPoster(key, info.poster || "");
        applyPoster(key);
      })
      .catch(() => {})
      .finally(() => {
        repairing--;
        pumpRepairs();
      });
  }
}
/** Put a repaired poster into every card of that title on screen. */
function applyPoster(key: string) {
  const url = posterFix[key];
  if (!url || preferences.reduced) return;
  for (const card of Array.from(app.querySelectorAll<HTMLElement>(".card[data-value]"))) {
    if (card.dataset.value !== key) continue;
    const cover = card.querySelector<HTMLElement>(".cover");
    if (!cover) continue;
    cover.classList.remove("loaded");
    const old = cover.querySelector("img");
    if (old) old.remove();
    cover.querySelector(".monogram")!.insertAdjacentHTML("afterend", artwork(url));
  }
  images.refresh(app);
}
/** Hero carousel. Slides are titles whose artwork is known to be usable:
    a failed image removes its title from Home, and never a live channel. */
function hasArt(item: Item) {
  const cover = coverOf(item);
  const url = artworkUrl(cover, profile().lite);
  return (
    !!url &&
    !brokenArt.has(url) &&
    !brokenArt.has(artworkUrl(cover, profile().lite, true)!)
  );
}
function heroCandidates(items = homeItems.length ? homeItems : allItems()) {
  if (preferences.reduced) return [];
  return items
    .filter((x) => x.kind !== "live" && hasArt(x))
    .filter((x) => {
      const art = heroArt[itemKey(x)];
      return !art || !brokenArt.has(artworkUrl(art, profile().lite, true, true)!);
    })
    .slice(0, 6);
}
function heroSlide(item: Item, index: number, active: boolean) {
  const key = itemKey(item),
    tag = quality(item.title),
    backdrop = heroArt[key];
  return (
    '<div class="slide ' +
    (backdrop ? "wide" : "poster " + tint(key)) +
    (active ? " active" : index < heroIndex ? " past" : "") +
    '" data-slide="' +
    index +
    '" data-key="' +
    escape(key) +
    '"><span class="slide-media">' +
    (backdrop
      ? artwork(backdrop, "", true, true)
      : artwork(coverOf(item), "", true)) +
    '</span><span class="slide-shade"></span><div class="slide-copy"><span class="eyebrow"><span dir="ltr">+NOVA</span> · ' +
    kindLabel(item.kind) +
    "</span><h1>" +
    escape(item.title) +
    '</h1><div class="meta">' +
    chip(item.year || "") +
    chip(kindLabel(item.kind)) +
    chip(tag, tag === "4K") +
    "</div>" +
    (item.description ? "<p>" + escape(item.description) + "</p>" : "") +
    '<div class="hero-actions">' +
    button(
      item.kind === "series"
        ? labelled("info", t("الحلقات", "Episodes"))
        : labelled("play", t("تشغيل", "Play")),
      "open",
      key,
      "pill gold slide-play",
      "hero:play",
      " data-direct",
    ) +
    button(
      labelled(
        "star",
        preferences.favorites.includes(key)
          ? t("في قائمتي", "In My List")
          : t("قائمتي", "My List"),
      ),
      "favorite",
      key,
      "pill slide-list",
      "hero:favorite",
    ) +
    "</div></div></div>"
  );
}
const SLIDE_STEP = 1480 + 32;
function trackOffset() {
  return "translateX(" + (ar() ? 1 : -1) * heroIndex * SLIDE_STEP + "px)";
}
function heroMarkup() {
  const slides = heroCandidates();
  if (!slides.length) {
    heroItem = undefined;
    heroIndex = 0;
    homeTouched = false;
    return (
      '<div class="hero-track"><div class="slide brand active"><span class="slide-media"><img src="assets/icon.png" alt=""></span><span class="slide-shade"></span><div class="slide-copy"><span class="eyebrow">+NOVA</span><h1>' +
      t("مكتبتك", "Your library") +
      "</h1><p>" +
      escape(
        t(
          (catalog?.categories.length || 0) +
            " حزمة جاهزة. افتح حزمة لبدء المشاهدة.",
          (catalog?.categories.length || 0) +
            " packages ready. Open one to start watching.",
        ),
      ) +
      "</p></div></div></div>"
    );
  }
  heroIndex = Math.min(heroIndex, slides.length - 1);
  heroItem = slides[heroIndex];
  return (
    '<div class="hero-track" style="transform:' +
    trackOffset() +
    '">' +
    slides.map((item, i) => heroSlide(item, i, i === heroIndex)).join("") +
    "</div>" +
    (slides.length > 1
      ? '<div class="spotlight">' +
        slides
          .map((_, i) => (i === heroIndex ? '<i class="active"></i>' : "<i></i>"))
          .join("") +
        "</div>"
      : "")
  );
}
/** Slide to another title in place (compositor transform; no rebuild). */
function showSlide(index: number, role?: "play" | "list") {
  const hero = document.getElementById("hero");
  const slides = hero
    ? Array.from(hero.querySelectorAll<HTMLElement>(".slide[data-slide]"))
    : [];
  if (!hero || slides.length < 2) return;
  const active = document.activeElement as HTMLElement | null;
  const focusRole =
    role ||
    (active?.closest("#hero")
      ? active.classList.contains("slide-list")
        ? "list"
        : "play"
      : undefined);
  heroIndex = (index + slides.length) % slides.length;
  heroItem = heroCandidates()[heroIndex];
  slides.forEach((slide, i) => {
    slide.classList.toggle("active", i === heroIndex);
    slide.classList.toggle("past", i < heroIndex);
  });
  const dots = hero.querySelectorAll(".spotlight i");
  for (let i = 0; i < dots.length; i++)
    dots[i].classList.toggle("active", i === heroIndex);
  hero.querySelector<HTMLElement>(".hero-track")!.style.transform = trackOffset();
  if (focusRole)
    focusInPlace(slides[heroIndex].querySelector<HTMLElement>(".slide-" + focusRole));
  fetchHeroArt(heroItem);
  images.refresh(app);
}
/** A backdrop arrived: upgrade that slide in place (poster → wide). */
function applyHeroArt(key: string) {
  const slide = Array.from(
    document.querySelectorAll<HTMLElement>("#hero .slide[data-key]"),
  ).find((x) => x.dataset.key === key);
  if (!slide || !heroArt[key]) return;
  slide.className =
    slide.className.replace(/\bposter\b|\btint-\d\b/g, "").replace(/\s+/g, " ").trim() +
    " wide";
  slide.querySelector(".slide-media")!.innerHTML = artwork(heroArt[key], "", true, true);
  images.refresh(app);
}
/** Rebuild the carousel when its set of titles changed (first load, a
    broken image dropped out); otherwise leave it running. */
function updateHero() {
  const hero = document.getElementById("hero");
  if (!hero) return;
  const now = heroCandidates().map(itemKey).join("|");
  const shown = Array.from(hero.querySelectorAll<HTMLElement>(".slide[data-key]"))
    .map((x) => x.dataset.key)
    .join("|");
  if (now === shown) return;
  const role = document.activeElement?.closest("#hero")
    ? (document.activeElement as HTMLElement).classList.contains("slide-list")
      ? "list"
      : "play"
    : !homeTouched && !shown
      ? "play"
      : undefined;
  hero.innerHTML = heroMarkup();
  images.refresh(app);
  if (role)
    focusInPlace(hero.querySelector<HTMLElement>(".slide.active .slide-" + role));
  if (role && !homeTouched) {
    const content = app.querySelector<HTMLElement>(".content");
    if (content) content.scrollTop = 0;
  }
  fetchHeroArt(heroItem);
}
/** Paints the loaded poster into the backdrop's 32×18 canvas; the browser's
    bilinear upscale turns it into a blur-like wash for one tiny draw call. */
function washBackdrop(root: ParentNode) {
  const wash = root.querySelector<HTMLCanvasElement>("canvas.wash");
  const img = root.querySelector<HTMLImageElement>(
    ".hero-poster img, .series-poster img",
  );
  if (!wash || !img) return;
  const draw = () => {
    if (!wash.isConnected || !img.naturalWidth) return;
    try {
      const context = wash.getContext("2d");
      if (!context) return;
      const w = img.naturalWidth,
        h = Math.min(img.naturalHeight, (w * 9) / 16);
      context.drawImage(img, 0, (img.naturalHeight - h) * 0.3, w, h, 0, 0, 32, 18);
      wash.classList.add("ready");
    } catch {}
  };
  if (img.complete && img.naturalWidth) draw();
  else img.addEventListener("load", draw, { once: true });
}
/** Programmatic re-focus that never scrolls: the viewer may have scrolled
    away with the mouse/wheel, and restoring focus must not yank the page. */
function focusInPlace(element: HTMLElement | null | undefined) {
  if (!element) return;
  const content = app.querySelector<HTMLElement>(".content");
  const top = content?.scrollTop || 0;
  element.focus({ preventScroll: true } as FocusOptions);
  if (content && content.scrollTop !== top) content.scrollTop = top;
}
/* Hero backdrops: landscape art from Xtream get_vod_info / get_series_info,
   fetched one title at a time (background requests, paused in playback) and
   remembered per account, including "none", so each title costs one call. */
let heroArt: Record<string, string> = {};
let heroArtBusy = false;
function loadHeroArt() {
  try {
    heroArt = JSON.parse(localStorage.getItem("nova-tv-art:" + scope) || "{}");
  } catch {
    heroArt = {};
  }
}
function fetchHeroArt(item?: Item) {
  // Light mode (older TVs) keeps the poster style: no extra info requests.
  if (!item || preview || !personal || heroArtBusy || player.item || profile().lite)
    return;
  if (item.kind !== "vod" && item.kind !== "series") return;
  const key = itemKey(item);
  if (key in heroArt) return;
  heroArtBusy = true;
  const owner = scope;
  (item.kind === "vod"
    ? personal.vodInfo(item.id, false)
    : personal.seriesInfo(item.id)
  )
    .then((info) => {
      if (owner !== scope) return;
      heroArt[key] = storableArt(info.backdrop) || "";
      const keys = Object.keys(heroArt);
      if (keys.length > 400) delete heroArt[keys[0]];
      try {
        localStorage.setItem("nova-tv-art:" + scope, JSON.stringify(heroArt));
      } catch {}
      if (heroArt[key]) applyHeroArt(key);
    })
    .catch(() => {})
    .finally(() => {
      heroArtBusy = false;
      // Warm the next spotlight title so rotation lands on a ready image.
      const next = heroCandidates().find((x) => !(itemKey(x) in heroArt));
      if (next && screen === "home" && !fullscreen)
        setTimeout(() => fetchHeroArt(next), 500);
    });
}
function categoryCard(category: Category) {
  const key = category.kind + ":" + category.id,
    cover = categoryCovers.get(key);
  return (
    '<button class="package" data-action="category" data-value="' +
    escape(key) +
    '" data-focus="package:' +
    escape(key) +
    '"><div class="package-art ' +
    tint(key) +
    (category.kind === "live" ? " logo" : "") +
    '"><span class="fallback">' +
    icon(category.kind) +
    "</span>" +
    // An empty <img> lets focus priming drop a cover in without a re-render.
    (preferences.reduced ? "" : artwork(cover) || '<img alt="">') +
    '</div><span class="package-shade"></span><span class="package-copy"><span class="package-name">' +
    escape(packageName(category.name)) +
    "</span><small>" +
    (category.itemCount
      ? t(category.itemCount + " عنصر", category.itemCount + " titles")
      : kindLabel(category.kind)) +
    "</small></span></button>"
  );
}
function heading(title: string, subtitle = "", backAction = "") {
  return (
    '<header class="section-heading">' +
    (backAction
      ? iconButton("back", t("رجوع", "Back"), backAction, "", "", true)
      : "") +
    "<div><h1>" +
    escape(title) +
    "</h1>" +
    (subtitle ? "<p>" + escape(subtitle) + "</p>" : "") +
    "</div></header>"
  );
}
function empty(message: string) {
  return (
    '<div class="empty-state"><span>' +
    icon(screen === "favorites" ? "star" : screen) +
    "</span><p>" +
    escape(message) +
    "</p></div>"
  );
}
function sectionTitle(kind: Kind) {
  return kind === "live"
    ? t("البث المباشر", "Live TV")
    : kind === "vod"
      ? t("الأفلام", "Movies")
      : t("المسلسلات", "Series");
}
function browse() {
  const kind = screen as Kind;
  if (!selectedCategory) {
    const categories = (catalog?.categories || []).filter(
        (x) => x.kind === kind,
      ),
      start = packageWindows.get(screen) || 0,
      size = profile().windowSize;
    return (
      '<div class="content">' +
      heading(
        sectionTitle(kind),
        categories.length
          ? t(
              categories.length + " حزمة · اختر حزمة لعرض محتواها",
              categories.length + " packages · pick one to browse",
            )
          : "",
      ) +
      '<div class="grid packages">' +
      categories
        .slice(start, start + size)
        .map(categoryCard)
        .join("") +
      (!categories.length
        ? empty(
            t(
              "لا توجد حزم متاحة في هذا القسم.",
              "No packages are available in this section.",
            ),
          )
        : "") +
      '</div><div class="page-controls">' +
      (start > 0 ? pageButton(false, "packages-previous") : "") +
      (start + size < categories.length
        ? pageButton(true, "packages-next")
        : "") +
      "</div></div>"
    );
  }
  const items = pageItems
    .filter((x) => x.kind === kind && x.categoryId === selectedCategory?.id)
    .slice(pageWindow, pageWindow + profile().windowSize);
  if (kind === "live") return liveSplit(items);
  return (
    '<div class="content">' +
    heading(
      packageName(selectedCategory.name),
      busy && !items.length
        ? t("جارٍ التحميل…", "Loading…")
        : (selectedCategory.itemCount
            ? t(
                selectedCategory.itemCount + " عنصر · ",
                selectedCategory.itemCount + " titles · ",
              )
            : "") +
            t(
              "اضغط OK مطولاً للحفظ في قائمتي",
              "Hold OK to save to My List",
            ),
      "back",
    ) +
    '<div class="grid">' +
    items.map(card).join("") +
    (!items.length && !busy
      ? empty(t("لا توجد عناوين في هذه الحزمة.", "No titles in this package."))
      : "") +
    "</div>" +
    pageControls() +
    "</div>"
  );
}
function pageButton(forward: boolean, action: string) {
  return button(
    forward
      ? "<span>" + t("التالي", "Next") + "</span>" + icon("next", "flip-rtl")
      : icon("next", "flip-ltr") + "<span>" + t("السابق", "Previous") + "</span>",
    action,
    "",
    "pill compact page",
  );
}
function pageControls() {
  return (
    '<div class="page-controls">' +
    (offset > 0 || pageWindow > 0 ? pageButton(false, "previous-page") : "") +
    (hasMore || pageWindow + profile().windowSize < pageItems.length
      ? pageButton(true, "more")
      : "") +
    "</div>"
  );
}
function liveSplit(items: Item[]) {
  const current = player.item ? itemKey(player.item) : "";
  const count = selectedCategory!.itemCount || items.length;
  return (
    '<div class="live-split"><div class="channel-list"><header class="channel-head">' +
    iconButton("back", t("الحزم", "Packages"), "back", "", "", true) +
    "<div><h1>" +
    escape(packageName(selectedCategory!.name)) +
    "</h1><small" +
    (busy ? ' class="busy">' + t("جارٍ تحميل القنوات…", "Loading channels…") : ">" + t(count + " قناة", count + " channels")) +
    '</small></div></header><div class="channels">' +
    items
      .map((item, i) => {
        const key = itemKey(item),
          selected = key === current;
        return (
          '<button class="channel-row' +
          (selected ? " selected" : "") +
          '" data-action="open" data-value="' +
          escape(key) +
          '" data-focus="item:' +
          escape(key) +
          '"><span class="channel-number">' +
          ("00" + (offset + pageWindow + i + 1)).slice(
            -Math.max(3, String(offset + pageWindow + i + 1).length),
          ) +
          '</span><span class="channel-logo">' +
          monogram(item.title) +
          artwork(item.logoUrl) +
          '</span><span class="channel-copy"><span class="channel-title">' +
          escape(item.title) +
          "</span>" +
          (selected
            ? '<small class="now"><i class="dot"></i>' +
              t("يعمل الآن", "Now playing") +
              "</small>"
            : "") +
          "</span>" +
          (preferences.favorites.includes(key) ? icon("star", "fav") : "") +
          (selected ? icon("play", "playing flip-rtl") : "") +
          "</button>"
        );
      })
      .join("") +
    (!items.length && !busy
      ? empty(
          t(
            "لا توجد قنوات قابلة للتشغيل في هذه الحزمة بعد.",
            "This package has no playable channels yet.",
          ),
        )
      : "") +
    pageControls() +
    '</div></div><div class="live-preview"><div class="preview-head">' +
    (player.item
      ? '<span class="preview-logo">' + artwork(player.item.logoUrl) + "</span>"
      : "") +
    '<div><span class="eyebrow live"><i class="dot"></i>' +
    t("البث المباشر", "LIVE TV") +
    "</span><h2>" +
    escape(
      player.item?.title || t("اختر قناة من القائمة", "Choose a channel from the list"),
    ) +
    '</h2></div><span id="player-status" class="status-pill" role="status"></span></div><div id="preview-slot" class="preview-slot">' +
    (!player.item
      ? "<span>" +
        icon("live") +
        t("اختر قناة وابدأ المشاهدة", "Select a channel to start watching") +
        "</span>"
      : "") +
    '</div><div class="preview-meta"><span class="chip">' +
    t("الآن", "NOW") +
    '</span><p id="epg">' +
    escape(
      programmes[0]?.title ||
        t("دليل البرامج غير متاح", "Program guide unavailable"),
    ) +
    '</p></div><div class="preview-actions">' +
    button(labelled("expand", t("ملء الشاشة", "Full screen")), "expand", "", "pill gold") +
    button(
      icon("play", "i-play") + icon("pause", "i-pause"),
      "toggle",
      "",
      "icon-btn",
      "toggle:",
      ' aria-label="' + t("تشغيل / إيقاف مؤقت", "Play / Pause") + '"',
    ) +
    button(
      labelled(
        "star",
        player.item && preferences.favorites.includes(itemKey(player.item))
          ? t("في قائمتي", "In My List")
          : t("قائمتي", "My List"),
      ),
      "favorite",
      player.item ? itemKey(player.item) : "",
    ) +
    tool(muted ? "muted" : "volume", muted ? t("إلغاء الكتم", "Unmute") : t("كتم الصوت", "Mute"), "mute", "", muted ? "active" : "") +
    tool("refresh", t("إعادة المحاولة", "Retry"), "retry") +
    tool("stop", t("إيقاف", "Stop"), "stop") +
    "</div></div></div>"
  );
}
function connect() {
  const field = (
    name: string,
    label: string,
    type = "text",
    placeholder = "",
  ) =>
    "<label>" +
    label +
    '<input name="' +
    name +
    '" type="' +
    type +
    '" data-focus="input:' +
    name +
    '" placeholder="' +
    escape(placeholder) +
    '" value="' +
    escape(connectDraft[name] || "") +
    '" autocomplete="off" required></label>';
  const submit =
    connectionTab === "managed"
      ? t("تسجيل الدخول", "Sign in")
      : connectionTab === "xtream"
        ? t("اتصال Xtream", "Connect Xtream")
        : t("تحميل القائمة", "Load playlist");
  return (
    '<div class="connect"><section class="connect-brand"><img class="connect-banner" src="assets/banner.png" alt=""><span class="connect-shade"></span>' +
    button(ar() ? "English" : "العربية", "language", "", "pill compact connect-language", "language:", " data-secondary") +
    '<div class="connect-copy"><img class="connect-logo" src="assets/icon.png" alt=""><h1 dir="ltr">+Nova</h1><p>' +
    t("مكتبتك مصممة للشاشة الكبيرة", "Your library, tuned for the big screen") +
    '</p><div class="meta">' +
    chip(t("بث مباشر", "LIVE TV")) +
    chip(t("أفلام", "MOVIES")) +
    chip(t("مسلسلات", "SERIES")) +
    chip("4K", true) +
    '</div></div></section><section class="connect-form"><h2>' +
    t("مرحباً بعودتك", "Welcome back") +
    "</h2><p>" +
    t(
      "سجّل الدخول بحساب ⁦+Nova⁩ أو اربط قائمتك مباشرة.",
      "Sign in with your +Nova account, or connect your own playlist.",
    ) +
    '</p><div class="tabs">' +
    [
      ["managed", t("حساب ⁦+Nova⁩", "+Nova account")],
      ["xtream", "Xtream"],
      ["m3u", "M3U"],
    ]
      .map(([id, label]) =>
        button(label, "tab", id, "tab" + (connectionTab === id ? " selected" : "")),
      )
      .join("") +
    '</div><form id="connect-form" class="glass">' +
    (connectionTab === "managed"
      ? field("email", t("البريد الإلكتروني", "Email"), "email", "name@example.com") +
        field("password", t("كلمة المرور", "Password"), "password", "••••••••") +
        "<small>" +
        t(
          "نفس الحساب المستخدم على الموقع وتطبيق الهاتف.",
          "The same account as the website and the phone app.",
        ) +
        "</small>"
      : connectionTab === "xtream"
        ? field("host", t("رابط الخادم", "Server URL"), "url", "http://provider.example:8080") +
          field("username", t("اسم المستخدم", "Username")) +
          field("password", t("كلمة المرور", "Password"), "password", "••••••••")
        : field("url", t("رابط M3U", "M3U URL"), "url", "http://provider.example/get.php?username=…&password=…&type=m3u_plus&output=ts") +
          "<small>" +
          t(
            "تبقى بيانات المزوّد على هذا الجهاز ولا تمرّ عبر خوادم ⁦+Nova⁩.",
            "Provider credentials stay on this device; they never pass through +Nova servers.",
          ) +
          "</small>") +
    '<p class="error" role="alert">' +
    escape(error) +
    '</p><div class="form-actions"><button type="submit" data-focus="connect" class="pill gold" ' +
    (busy ? "disabled" : "") +
    ">" +
    (busy
      ? '<i class="spin"></i><span>' + t("جارٍ الاتصال…", "Connecting…") + "</span>"
      : labelled("play", submit)) +
    "</button></div></form><small class=\"connect-note\">" +
    (!secure.persistent
      ? t(
          "تسجيل الدخول مؤقت على هذا الجهاز حتى تتوفر الحماية الآمنة.",
          "Sign-in is temporary until secure storage is available.",
        )
      : t(
          "يتم حفظ اتصالك بأمان على هذا التلفاز.",
          "Your connection is saved securely on this TV.",
        )) +
    ' · <span dir="ltr">+Nova TV</span></small>' +
    (!window.tizen
      ? '<a class="preview-link" href="?preview=1">' +
        t("افتح معاينة التصميم", "Open design preview") +
        "</a>"
      : "") +
    "</section></div>"
  );
}
function choice(label: string, action: string, value: string, selected: boolean) {
  return button(label, action, value, "choice" + (selected ? " selected" : ""));
}
function settingsCard(title: string, body: string, content: string) {
  return (
    '<section class="glass"><h3>' +
    title +
    "</h3>" +
    (body ? "<p>" + body + "</p>" : "") +
    content +
    "</section>"
  );
}
function settings() {
  const connection =
    saved?.mode === "managed"
      ? t("متصل بحساب ⁦+Nova⁩", "Connected with a +Nova account")
      : saved?.mode === "personal"
        ? t(
            "متصل بقائمة " + (saved.provider.type === "xtream" ? "Xtream" : "M3U"),
            "Connected to an " +
              (saved.provider.type === "xtream" ? "Xtream" : "M3U") +
              " playlist",
          )
        : preview
          ? t("معاينة محلية", "Local preview")
          : "";
  // Who this TV is signed in as. Playlists show only the server name, never
  // the username, password or full link.
  const host = (value: string) => {
    try {
      return new URL(httpUrl(value)).hostname;
    } catch {
      return "";
    }
  };
  const account =
    saved?.mode === "managed"
      ? {
          badge: "+Nova",
          title: t("حساب ⁦+Nova⁩", "+Nova account"),
          detail: saved.auth.user?.email || "",
        }
      : saved?.mode === "personal"
        ? {
            badge: saved.provider.type === "xtream" ? "Xtream" : "M3U",
            title:
              saved.provider.type === "xtream"
                ? t("قائمة Xtream", "Xtream playlist")
                : t("قائمة M3U", "M3U playlist"),
            detail: host(saved.provider.type === "xtream" ? saved.provider.host : saved.provider.url),
          }
        : undefined;
  const accountRow = account
    ? '<div class="account-row"><span class="account-badge"><bdi dir="ltr">' +
      escape(account.badge) +
      "</bdi></span><div><strong>" +
      account.title +
      "</strong>" +
      (account.detail ? '<span dir="ltr">' + escape(account.detail) + "</span>" : "") +
      "</div></div>"
    : "";
  const guide = (key: string, meaning: string) =>
    '<div class="guide-row"><span class="guide-key">' +
    key +
    "</span><span>" +
    meaning +
    "</span></div>";
  return (
    '<div class="content">' +
    heading(t("الإعدادات", "Settings"), connection) +
    '<div class="settings-grid"><div class="settings-col">' +
    settingsCard(
      t("اللغة", "Language"),
      t("لغة الواجهة على هذا التلفاز.", "Interface language on this TV."),
      '<div class="choices">' +
        choice("العربية", "language", "ar", ar()) +
        choice("English", "language", "en", !ar()) +
        "</div>",
    ) +
    settingsCard(
      t("الأداء", "Performance"),
      t(
        "الوضع الخفيف يحتفظ بالتصميم ويقلل الحركة والعناصر المعروضة وحجم الصور المدعومة.",
        "Light mode keeps the design with less animation, fewer mounted items and smaller supported artwork.",
      ),
      '<div class="choices">' +
        choice(t("تلقائي", "Automatic"), "performance", "auto", preferences.performance === "auto") +
        choice(t("خفيف", "Light"), "performance", "lite", preferences.performance === "lite") +
        choice(t("كامل", "Full"), "performance", "full", preferences.performance === "full") +
        "</div>",
    ) +
    settingsCard(
      t("الأغلفة", "Artwork"),
      t(
        "تقليل المرئيات يوقف تحميل الأغلفة البعيدة على الأجهزة الضعيفة.",
        "Reduced visuals turns remote artwork off on weaker hardware.",
      ),
      '<div class="choices">' +
        choice(t("أغلفة محسّنة", "Optimized covers"), "reduced", "off", !preferences.reduced) +
        choice(t("تقليل المرئيات", "Reduced visuals"), "reduced", "on", preferences.reduced) +
        "</div>",
    ) +
    '</div><div class="settings-col">' +
    settingsCard(
      t("المكتبة والاتصال", "Library & connection"),
      t(
        "حدّث قائمة الحزم من المزوّد أو سجّل الخروج من هذا التلفاز.",
        "Refresh the package index from your provider, or sign out of this TV.",
      ),
      accountRow +
        '<div class="settings-actions">' +
        button(labelled("refresh", t("تحديث المكتبة", "Refresh library")), "refresh") +
        button(labelled("logout", t("تسجيل الخروج", "Sign out")), "logout") +
        "</div>",
    ) +
    settingsCard(
      t("التنقل بالريموت", "Remote guide"),
      "",
      guide("OK", t("تشغيل / فتح", "Play / open")) +
        guide(
          t("ضغطة مطوّلة على OK", "Hold OK"),
          t("حفظ في قائمتي أو إزالته", "Save to / remove from My List"),
        ) +
        guide('<span dir="ltr">CH + / −</span>', t("القناة التالية / السابقة", "Next / previous channel")) +
        guide(
          t("رجوع", "Back"),
          t("القسم السابق · الخروج من ملء الشاشة", "Previous section · leave full screen"),
        ),
    ) +
    '<small class="footnote" dir="ltr">+Nova TV</small></div></div></div>'
  );
}
function search() {
  return (
    '<div class="content">' +
    heading(
      t("البحث", "Search"),
      t("أفلام، مسلسلات وقنوات", "Movies, series and channels"),
    ) +
    '<div class="search-field">' +
    icon("search") +
    '<input id="search" data-focus="search" type="search" placeholder="' +
    t("ابحث عن فيلم أو مسلسل أو قناة", "Search movies, series or channels") +
    '" value="' +
    escape(searchQuery) +
    '"></div><div class="grid search-results">' +
    searchItems.slice(0, profile().windowSize).map(card).join("") +
    "</div>" +
    (searchBusy
      ? '<p class="search-status" role="status"><i class="spin"></i>' +
        t("جارٍ البحث…", "Searching…") +
        "</p>"
      : !searchItems.length
        ? empty(
            searchQuery.trim()
              ? t("لم يتم العثور على نتائج.", "No matching titles found.")
              : t(
                  "اكتب اسم قناة أو فيلم أو مسلسل.",
                  "Enter a channel, movie or series name.",
                ),
          )
        : "") +
    "</div>"
  );
}
function favorites() {
  const start = packageWindows.get("favorites") || 0;
  const items = allItems().filter((x) =>
    preferences.favorites.includes(itemKey(x)),
  );
  return (
    '<div class="content">' +
    heading(
      t("قائمتي", "My List"),
      preferences.favorites.length
        ? t(
            preferences.favorites.length + " عنصر محفوظ",
            preferences.favorites.length + " saved titles",
          )
        : "",
    ) +
    '<div class="grid">' +
    items
      .slice(start, start + profile().windowSize)
      .map(card)
      .join("") +
    "</div>" +
    (!preferences.favorites.length
      ? empty(
          t(
            "أضف عناوين إلى قائمتك بالضغط مطولاً على OK أو بزر النجمة.",
            "Save titles by holding OK or with the star button.",
          ),
        )
      : "") +
    '<div class="page-controls">' +
    (start ? pageButton(false, "packages-previous") : "") +
    (start + profile().windowSize < preferences.favorites.length
      ? pageButton(true, "packages-next")
      : "") +
    "</div></div>"
  );
}
function episodeKey(episode: Episode) {
  return itemKey({ ...episode, kind: "series" });
}
/** Most recently played episode of the open series; a finished one hands
    over to the next episode. */
function continueEpisode(): Episode | undefined {
  for (const key of preferences.history) {
    const index = episodes.findIndex((x) => episodeKey(x) === key);
    if (index < 0) continue;
    return preferences.resume[key] || index + 1 >= episodes.length
      ? episodes[index]
      : episodes[index + 1];
  }
  return undefined;
}
/** Providers often name episodes "<series title> - S01E03"; keep only what
    is specific to the episode. */
function episodeTitle(episode: Episode) {
  let title = episode.title.trim();
  const series = seriesItem?.title.trim() || "";
  if (series && title.toLowerCase().indexOf(series.toLowerCase()) === 0)
    title = title.slice(series.length);
  title = title
    .replace(/\bS\d{1,3}\s*[-.]?\s*E\d{1,4}\b/gi, "")
    .replace(/^[\s\-–—:|·.]+|[\s\-–—:|·.]+$/g, "")
    .trim();
  return /^(episode|ep|الحلقة)?\s*\d+$/i.test(title) ? "" : title;
}
function minutes(seconds?: number) {
  return seconds
    ? t(Math.round(seconds / 60) + " د", Math.round(seconds / 60) + " min")
    : "";
}
function episodeCard(episode: Episode, resumeKey: string) {
  const key = episodeKey(episode),
    resume = preferences.resume[key] || 0,
    length = (episode.durationSeconds || 0) * 1000,
    progress = resume && length ? Math.min(100, (resume / length) * 100) : 0;
  return button(
    '<span class="episode-still ' +
      tint(key) +
      (episode.image ? "" : " no-still") +
      '"><b class="episode-big">' +
      episode.episode +
      "</b>" +
      // No provider still: the series backdrop (or poster) stands in, dimmed
      // under the episode number.
      artwork(episode.image || seriesInfo?.backdrop || seriesItem?.logoUrl) +
      '<span class="scrim"></span><span class="episode-tag">' +
      t("ح", "E") +
      episode.episode +
      "</span>" +
      (episode.durationSeconds
        ? '<span class="year">' + minutes(episode.durationSeconds) + "</span>"
        : "") +
      '<span class="episode-play">' +
      icon("play", "flip-rtl") +
      "</span>" +
      (progress
        ? '<span class="episode-progress"><i style="width:' +
          progress.toFixed(1) +
          '%"></i></span>'
        : "") +
      '</span><span class="episode-meta"><small>' +
      (key === resumeKey
        ? '<i class="dot"></i>' + t("تابع المشاهدة", "Continue watching")
        : t("الحلقة ", "Episode ") +
          episode.episode +
          (episode.airDate ? " · " + escape(episode.airDate.slice(0, 4)) : "")) +
      "</small>" +
      (episodeTitle(episode)
        ? "<strong>" + escape(episodeTitle(episode)) + "</strong>"
        : "") +
      (episode.description
        ? "<em>" + escape(episode.description) + "</em>"
        : "") +
      "</span>",
    "episode",
    episode.id,
    "episode" + (key === resumeKey ? " resume" : ""),
  );
}
function series() {
  const seasons = Array.from(new Set(episodes.map((x) => x.season))).sort(
    (a, b) => a - b,
  );
  const visible = episodes.filter((x) => x.season === episodeSeason);
  const next = continueEpisode();
  const first = next || visible[0] || episodes[0];
  const resuming = !!next && (preferences.resume[episodeKey(next)] || 0) > 0;
  const key = itemKey(seriesItem!);
  const info = seriesInfo || {};
  const backdrop = info.backdrop ? artwork(info.backdrop, "", true) : "";
  const plot = info.plot || seriesItem!.description || "";
  return (
    '<div class="series-backdrop' +
    (backdrop ? " has-image" : "") +
    '">' +
    (backdrop || '<canvas class="wash" width="32" height="18"></canvas>') +
    '</div><div class="content series-detail"><div class="series-summary">' +
    iconButton("back", t("رجوع", "Back"), "back", "", "", true) +
    '<div class="series-poster ' +
    tint(key) +
    '">' +
    monogram(seriesItem!.title) +
    artwork(coverOf(seriesItem!)) +
    '</div><div class="series-copy"><span class="eyebrow"><span dir="ltr">+NOVA</span> · ' +
    t("مسلسل", "SERIES") +
    "</span><h1>" +
    escape(seriesItem!.title) +
    '</h1><div class="meta">' +
    (info.rating
      ? '<span class="chip gold">' + icon("star") + escape(info.rating) + "</span>"
      : "") +
    chip(info.year || seriesItem!.year || "") +
    (seasons.length
      ? chip(
          seasons.length === 1
            ? t("موسم واحد", "1 SEASON")
            : t(seasons.length + " مواسم", seasons.length + " SEASONS"),
        )
      : "") +
    (episodes.length
      ? chip(t(episodes.length + " حلقة", episodes.length + " EPISODES"))
      : "") +
    (info.genre ? '<span class="genre">' + escape(info.genre) + "</span>" : "") +
    "</div>" +
    (plot ? "<p>" + escape(plot) + "</p>" : "") +
    '<div class="hero-actions">' +
    (first
      ? button(
          labelled(
            "play",
            resuming
              ? t(
                  "تابع م" + first.season + " ح" + first.episode,
                  "Continue S" + first.season + " E" + first.episode,
                )
              : t(
                  "تشغيل م" + first.season + " ح" + first.episode,
                  "Play S" + first.season + " E" + first.episode,
                ),
          ),
          "episode",
          first.id,
          "pill gold",
        )
      : "") +
    button(
      labelled(
        "star",
        preferences.favorites.includes(key)
          ? t("في قائمتي", "In My List")
          : t("قائمتي", "My List"),
      ),
      "favorite",
      key,
    ) +
    "</div></div></div>" +
    (seasons.length > 1
      ? '<div class="season-tabs">' +
        seasons
          .map((season) =>
            choice(
              t("الموسم ", "Season ") +
                season +
                "<small>" +
                episodes.filter((x) => x.season === season).length +
                "</small>",
              "season",
              String(season),
              season === episodeSeason,
            ),
          )
          .join("") +
        "</div>"
      : "") +
    (episodes.length
      ? '<h2 class="section-title accent">' +
        t("الموسم ", "Season ") +
        episodeSeason +
        "<small>" +
        t(visible.length + " حلقة", visible.length + " episodes") +
        "</small></h2>"
      : "") +
    '<div class="episode-grid">' +
    visible
      .slice(episodeWindow, episodeWindow + profile().windowSize)
      .map((episode) => episodeCard(episode, next ? episodeKey(next) : ""))
      .join("") +
    '</div><div class="page-controls">' +
    (episodeWindow ? pageButton(false, "episodes-previous") : "") +
    (episodeWindow + profile().windowSize < visible.length
      ? pageButton(true, "episodes-next")
      : "") +
    "</div>" +
    (!episodes.length && !busy
      ? empty(t("لا توجد حلقات متاحة.", "No episodes available."))
      : "") +
    "</div>"
  );
}
/** Episode of the open series that is playing, and the one after it. */
/** Movie details (Android has none; Xtream get_vod_info fills it in). */
function movie() {
  const item = movieItem!,
    info = movieInfo || {},
    key = itemKey(item),
    tag = quality(item.title),
    resume = preferences.resume[key] || 0,
    length = (info.durationSeconds || 0) * 1000,
    backdrop = info.backdrop ? artwork(info.backdrop, "", true) : "",
    plot = info.plot || item.description || "";
  const credits = [
    info.director ? t("إخراج: ", "Director: ") + info.director : "",
    info.cast ? t("بطولة: ", "Cast: ") + info.cast : "",
  ].filter(Boolean);
  return (
    '<div class="series-backdrop' +
    (backdrop ? " has-image" : "") +
    '">' +
    (backdrop || '<canvas class="wash" width="32" height="18"></canvas>') +
    '</div><div class="content series-detail movie-detail"><div class="series-summary">' +
    iconButton("back", t("رجوع", "Back"), "back", "", "", true) +
    '<div class="series-poster ' +
    tint(key) +
    '">' +
    monogram(item.title) +
    artwork(coverOf(item)) +
    '</div><div class="series-copy"><span class="eyebrow"><span dir="ltr">+NOVA</span> · ' +
    t("فيلم", "MOVIE") +
    "</span><h1>" +
    escape(item.title) +
    '</h1><div class="meta">' +
    (info.rating
      ? '<span class="chip gold">' + icon("star") + escape(info.rating) + "</span>"
      : "") +
    chip(info.year || item.year || "") +
    chip(minutes(info.durationSeconds)) +
    chip(tag, tag === "4K") +
    (info.genre ? '<span class="genre">' + escape(info.genre) + "</span>" : "") +
    "</div>" +
    (plot ? "<p>" + escape(plot) + "</p>" : movieInfo ? "" : '<p class="muted">' + t("جارٍ تحميل التفاصيل…", "Loading details…") + "</p>") +
    (credits.length
      ? '<p class="credits">' + escape(credits.join("  ·  ")) + "</p>"
      : "") +
    '<div class="hero-actions">' +
    (resume > 0
      ? button(
          labelled("play", t("استئناف من ", "Resume from ") + time(resume)),
          "play-movie",
          "resume",
          "pill gold",
        ) +
        button(labelled("rewind", t("من البداية", "Start over")), "play-movie", "start")
      : button(labelled("play", t("تشغيل", "Play")), "play-movie", "start", "pill gold")) +
    button(
      labelled(
        "star",
        preferences.favorites.includes(key)
          ? t("في قائمتي", "In My List")
          : t("قائمتي", "My List"),
      ),
      "favorite",
      key,
    ) +
    "</div>" +
    (resume > 0 && length
      ? '<div class="movie-progress"><span class="episode-progress"><i style="width:' +
        Math.min(100, (resume / length) * 100).toFixed(1) +
        '%"></i></span><small>' +
        t("متبقٍ ", "") +
        minutes(Math.max(0, (length - resume) / 1000)) +
        t("", " left") +
        "</small></div>"
      : "") +
    "</div></div>" +
    '<div class="movie-more">' +
    rail(
      t("المزيد من هذه الحزمة", "More like this"),
      allItems().filter(
        (x) =>
          x.kind === "vod" &&
          x.categoryId === item.categoryId &&
          itemKey(x) !== key,
      ),
    ) +
    "</div></div>"
  );
}
async function openMovie(item: Item) {
  if (player.item) {
    checkpoint();
    player.stop();
  }
  // Opening a title from "More like this" keeps the original way back.
  if (!movieItem)
    detailReturn = (document.activeElement as HTMLElement)?.dataset.focus || "";
  movieItem = item;
  movieInfo = undefined;
  render();
  if (!personal || preview) {
    movieInfo = {};
    return;
  }
  const run = ++generation;
  try {
    const info = await personal.vodInfo(item.id);
    if (info.poster && !hasArt(item)) rememberPoster(itemKey(item), info.poster);
    if (run === generation && movieItem === item) {
      movieInfo = info;
      render();
    }
  } catch {
    if (run === generation && movieItem === item) {
      movieInfo = {};
      render();
    }
  }
}
function playingEpisode() {
  const item = player.item;
  if (!item || item.kind !== "series" || !item.seriesId) return {};
  const index = episodes.findIndex(
    (x) => x.id === item.id && x.seriesId === item.seriesId,
  );
  return { current: episodes[index], next: index >= 0 ? episodes[index + 1] : undefined };
}
function channelNumber() {
  if (player.item?.kind !== "live") return 0;
  const index = pageItems
    .filter((x) => x.kind === "live")
    .findIndex((x) => x.id === player.item!.id);
  return index < 0 ? 0 : offset + index + 1;
}
/** Round tool button with a caption that appears under it while focused. */
function tool(glyph: string, label: string, action: string, value = "", className = "") {
  return button(
    icon(glyph),
    action,
    value,
    "icon-btn tool" + (className ? " " + className : ""),
    action + ":" + value,
    ' aria-label="' + escape(label) + '" data-label="' + escape(label) + '"',
  );
}
function playbackScreen() {
  const item = player.item,
    live = item?.kind === "live",
    key = item ? itemKey(item) : "";
  const { current, next } = playingEpisode();
  const channel = channelNumber();
  const subline = live
    ? '<p id="epg">' +
      escape(
        programmes[0]?.title ||
          t("دليل البرامج غير متاح", "Program guide unavailable"),
      ) +
      "</p>"
    : current
      ? "<p>" +
        escape(
          t("الموسم ", "Season ") +
            current.season +
            " · " +
            t("الحلقة ", "Episode ") +
            current.episode +
            (episodeTitle(current) ? " · " + episodeTitle(current) : ""),
        ) +
        "</p>"
      : item?.description
        ? "<p>" + escape(item.description) + "</p>"
        : "";
  return (
    '<div class="full-player' +
    (live ? " is-live" : "") +
    '"><i class="player-spinner"></i><div class="player-top">' +
    iconButton("back", t("رجوع", "Back"), "collapse", "", "", true) +
    '<span class="player-thumb' +
    (live ? " logo" : "") +
    '">' +
    (item ? monogram(item.title) + artwork(coverOf(item)) : "") +
    '</span><div class="player-heading"><div class="player-eyebrow">' +
    (live
      ? '<span class="eyebrow live"><i class="dot"></i>' +
        t("مباشر", "LIVE") +
        (channel ? " · CH " + ("00" + channel).slice(-3) : "") +
        "</span>"
      : '<span class="eyebrow"><span dir="ltr">+NOVA</span> · ' +
        (item ? kindLabel(item.kind) : "") +
        "</span>") +
    '<span id="player-status" class="status-pill" role="status"></span></div><h1>' +
    escape(current && seriesItem ? seriesItem.title : item?.title) +
    "</h1>" +
    subline +
    '</div><span class="mute-flag">' +
    icon("muted") +
    '</span><div class="clock" id="clock" dir="ltr">' +
    clock() +
    '</div></div><div class="player-error" role="alert"><span>' +
    icon("warning") +
    "</span><div><h2>" +
    t("تعذر تشغيل هذا المصدر", "This source could not play") +
    "</h2><p>" +
    t(
      "قد تكون القناة متوقفة لدى المزوّد أو بصيغة غير مدعومة. أعد المحاولة أو اختر مصدراً آخر.",
      "The provider may have this channel off-air, or it uses an unsupported format. Retry or pick another source.",
    ) +
    "</p></div></div>" +
    '<div id="subtitle" class="subtitle"></div><div class="player-bottom">' +
    (live
      ? ""
      : '<button class="scrubber" data-action="toggle" data-value="" data-focus="scrub:" aria-label="' +
        t("شريط التقدم", "Timeline") +
        '"><span class="timeline"><i id="progress"></i></span></button><div class="player-times"><span id="position"></span><span id="duration"></span></div>') +
    '<div class="player-actions"><div class="player-side">' +
    (next
      ? button(
          labelled("skip", t("الحلقة التالية", "Next episode")),
          "next-episode",
          "",
          "pill compact",
        )
      : live
        ? '<span class="live-now"><i class="dot"></i>' +
          t("بث مباشر الآن", "Live now") +
          "</span>"
        : "") +
    '</div><div class="transport">' +
    (live
      ? tool("previous", t("القناة السابقة", "Previous channel"), "previous-channel")
      : tool("rewind", t("رجوع 15 ثانية", "Back 15 s"), "rewind")) +
    button(
      icon("play", "i-play") + icon("pause", "i-pause"),
      "toggle",
      "",
      "play-toggle",
      "toggle:",
      ' aria-label="' + t("تشغيل / إيقاف مؤقت", "Play / Pause") + '" data-primary',
    ) +
    (live
      ? tool("skip", t("القناة التالية", "Next channel"), "next-channel")
      : tool("forward", t("تقديم 15 ثانية", "Forward 15 s"), "forward")) +
    '</div><div class="player-side tools">' +
    tool(muted ? "muted" : "volume", muted ? t("إلغاء الكتم", "Unmute") : t("كتم الصوت", "Mute"), "mute", "", muted ? "active" : "") +
    tool("subtitles", t("الصوت والترجمة", "Audio & subtitles"), "tracks") +
    tool("aspect", fill ? t("ملء الشاشة", "Fill") : t("احتواء", "Fit"), "aspect", "", fill ? "active" : "") +
    tool(
      "star",
      preferences.favorites.includes(key)
        ? t("في قائمتي", "In My List")
        : t("قائمتي", "My List"),
      "favorite",
      key,
      preferences.favorites.includes(key) ? "active" : "",
    ) +
    tool("refresh", t("إعادة المحاولة", "Retry"), "retry") +
    tool("stop", t("إيقاف", "Stop"), "stop") +
    "</div></div></div></div>"
  );
}
let lastViewId = "";
const parked: {
  id: string;
  node: HTMLElement;
  view: ReturnType<typeof captureView>;
}[] = [];
function parkable(id: string) {
  const [name, category, series, movie, full] = id.split("|");
  return (
    !series &&
    !movie &&
    full === "false" &&
    name !== "connect" &&
    name !== "settings" &&
    !(name === "live" && category)
  );
}
/** Details or full-screen playback: the screens a parked list returns from. */
function opensTitle(id: string) {
  const [, , series, movie, full] = id.split("|");
  return !!series || !!movie || full === "true";
}
/** Going one level deeper: a title from a list, or a package from its wall. */
function descends(from: string, to: string) {
  if (opensTitle(to)) return true;
  const [fromName, fromCategory] = from.split("|");
  const [toName, toCategory] = to.split("|");
  return fromName === toName && !fromCategory && !!toCategory;
}
/** Bring a restored screen up to date: covers that arrived while it was
    parked, My List stars and resume bars. */
function syncCards(root: HTMLElement) {
  for (const tile of Array.from(root.querySelectorAll<HTMLElement>(".package[data-value]"))) {
    const img = tile.querySelector<HTMLImageElement>("img");
    const cover = categoryCovers.get(tile.dataset.value!);
    if (img && cover && !img.getAttribute("src") && !img.dataset.src && !preferences.reduced)
      img.dataset.src = artworkUrl(cover, profile().lite)!;
  }
  for (const card of Array.from(root.querySelectorAll<HTMLElement>(".card[data-value]"))) {
    const key = card.dataset.value!;
    const cover = card.querySelector<HTMLElement>(".cover");
    if (!cover) continue;
    const heart = cover.querySelector(".heart");
    const favorite = preferences.favorites.includes(key);
    if (favorite && !heart)
      cover.insertAdjacentHTML("beforeend", '<span class="heart">' + icon("star") + "</span>");
    if (!favorite && heart) heart.remove();
    const resume = preferences.resume[key] || 0,
      length = preferences.lengths[key] || 0;
    let bar = cover.querySelector<HTMLElement>(".episode-progress i");
    if (resume && length) {
      if (!bar) {
        cover
          .querySelector(".scrim")
          ?.insertAdjacentHTML("afterend", '<span class="episode-progress"><i></i></span>');
        bar = cover.querySelector<HTMLElement>(".episode-progress i");
      }
      if (bar) bar.style.width = Math.min(100, (resume / length) * 100).toFixed(1) + "%";
    } else cover.querySelector(".episode-progress")?.remove();
  }
}
function render() {
  const activeInput =
    document.activeElement instanceof HTMLInputElement
      ? document.activeElement
      : undefined;
  const selection =
    activeInput?.type === "search" ? activeInput.selectionStart : null;
  categoryCovers.clear();
  for (const key in savedCovers)
    if (savedCovers[key]) categoryCovers.set(key, savedCovers[key]);
  // Covers fetched this session that may not be stored (links carrying
  // playlist credentials) still count until the app closes.
  primedCovers.forEach((image, key) => {
    if (!categoryCovers.has(key)) categoryCovers.set(key, image);
  });
  // Account catalogs carry a cover per package (the server picks each
  // package's first artwork), so walls need no per-package requests.
  for (const category of catalog?.categories || []) {
    const cover = category.kind + ":" + category.id;
    const art = safeArtwork(category.coverUrl);
    if (art && !categoryCovers.has(cover)) categoryCovers.set(cover, art);
  }
  let learned = false;
  for (const item of allItems()) {
    const cover = item.kind + ":" + item.categoryId;
    if (!item.categoryId || !item.logoUrl || categoryCovers.has(cover)) continue;
    categoryCovers.set(cover, item.logoUrl);
    if (!savedCovers[cover] && storableArt(item.logoUrl)) {
      savedCovers[cover] = storableArt(item.logoUrl)!;
      learned = true;
    }
  }
  if (learned && scope)
    try {
      localStorage.setItem("nova-tv-covers:" + scope, JSON.stringify(savedCovers));
    } catch {}
  const old = (document.activeElement as HTMLElement)?.dataset.focus;
  const key = focusKey || old;
  // Same view re-rendered (favourite toggled, busy flag…): keep positions.
  const viewId = [screen, selectedCategory?.id, seriesItem?.id, movieItem?.id, fullscreen].join("|");
  const view = viewId === lastViewId && !focusKey ? captureView() : undefined;
  if (lastViewId && parkable(lastViewId) && descends(lastViewId, viewId)) {
    const leaving = app.querySelector<HTMLElement>(".content");
    if (leaving)
      parked.push({ id: lastViewId, node: leaving, view: captureView() });
  } else if (
    viewId !== lastViewId &&
    !opensTitle(viewId) &&
    !parked.some((entry) => entry.id === viewId)
  )
    // Any other destination (another section, Settings, sign-out) drops them.
    parked.length = 0;
  lastViewId = viewId;
  focusKey = "";
  document.documentElement.lang = preferences.language;
  document.documentElement.dir = ar() ? "rtl" : "ltr";
  canvas.classList.toggle("lite", profile().lite);
  images.configure(profile().lite ? 2 : 4, profile().lite ? 0.5 : 1);
  app.classList.toggle("has-video", !!player.item);
  const content =
    screen === "home"
      ? home()
      : screen === "search"
        ? search()
        : screen === "settings"
          ? settings()
          : screen === "favorites"
            ? favorites()
            : browse();
  app.innerHTML =
    screen === "connect"
      ? connect()
      : fullscreen
        ? playbackScreen()
        : (seriesItem || movieItem || (screen === "live" && selectedCategory)
            ? ""
            : sidebar()) +
          (seriesItem ? series() : movieItem ? movie() : content) +
          (busy
            ? '<div class="loading" role="status"><i class="spin"></i>' +
              t("جارٍ التحميل…", "Loading…") +
              "</div>"
            : "") +
          (error
            ? '<div class="banner" role="alert">' + escape(error) + "</div>"
            : "") +
          (preview
            ? '<span class="preview-label">' +
              t("معاينة محلية", "Local preview") +
              "</span>"
            : "");
  // Back to a parked screen: reuse its nodes instead of the fresh markup.
  let restored: ReturnType<typeof captureView> | undefined;
  const index = parked.findIndex((entry) => entry.id === viewId);
  if (index >= 0) {
    const entry = parked[index];
    parked.length = index;
    const fresh = app.querySelector<HTMLElement>(".content");
    if (fresh) {
      fresh.replaceWith(entry.node);
      restored = entry.view;
      syncCards(entry.node);
    }
  }
  images.refresh(app);
  washBackdrop(app);
  app.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
    img.addEventListener(
      "error",
      () => {
        img.style.display = "none";
      },
      { once: true },
    );
  });
  const inputs = app.querySelectorAll<HTMLInputElement>("input");
  for (const input of inputs)
    input.addEventListener("focus", () => {
      input.scrollIntoView({ block: "nearest" });
    });
  const form = document.getElementById(
    "connect-form",
  ) as HTMLFormElement | null;
  if (form) form.oninput = (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name) connectDraft[input.name] = input.value;
  };
  if (form)
    form.onsubmit = (event) => {
      event.preventDefault();
      void signIn(new FormData(form));
    };
  const searchInput = document.getElementById(
    "search",
  ) as HTMLInputElement | null;
  if (searchInput)
    searchInput.oninput = () => {
      searchQuery = searchInput.value;
      searchRun++;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => void searchCatalog(), 350);
    };
  if (view || restored) {
    restoreRails((view || restored)!);
    const content = app.querySelector<HTMLElement>(".content");
    if (content) content.scrollTop = (view || restored)!.top;
  }
  if (pointerInSidebar) app.querySelector(".sidebar")?.classList.add("expanded");
  const elements = focusables();
  const target =
    (view ? railTarget(view) : undefined) ||
    (key ? elements.find((x) => x.dataset.focus === key) : undefined) ||
    elements.find((x) => x.hasAttribute("data-primary")) ||
    elements.find(
      (x) => !x.closest(".sidebar") && !x.hasAttribute("data-secondary"),
    ) ||
    elements[0];
  if (restored) {
    focusInPlace(
      railTarget(restored) ||
        (restored.focus
          ? elements.find((x) => x.dataset.focus === restored!.focus)
          : undefined) ||
        target,
    );
    if (screen === "home") setTimeout(refreshHome, 0);
  } else if (view) focusInPlace(target);
  else target?.focus();
  if (
    target instanceof HTMLInputElement &&
    target.type === "search" &&
    selection !== null
  )
    target.setSelectionRange(selection, selection);
  updatePlayer();
  showControls();
  requestAnimationFrame(resizePlayer);
  app
    .querySelector(".content")
    ?.addEventListener("scroll", schedulePrime, { passive: true } as AddEventListenerOptions);
  if (app.querySelector(".package") || coverBacklog.length) schedulePrime();
  if (screen === "home" && !fullscreen) fetchHeroArt(heroItem);
}
function focusables() {
  return Array.from(
    app.querySelectorAll<HTMLElement>("button:not([disabled]),input,a[href]"),
  ).filter((x) => x.getClientRects().length > 0);
}
function resize() {
  const scale = Math.min(innerWidth / 1920, innerHeight / 1080);
  canvas.style.transform = "scale(" + scale + ")";
  canvas.style.left = (innerWidth - 1920 * scale) / 2 + "px";
  canvas.style.top = (innerHeight - 1080 * scale) / 2 + "px";
}
function resizePlayer() {
  if (!player.item) return;
  if (fullscreen) player.rect(0, 0, 1920, 1080);
  else {
    const slot = document.getElementById("preview-slot");
    if (!slot) return;
    const r = slot.getBoundingClientRect(),
      c = canvas.getBoundingClientRect();
    const scale = c.width / 1920;
    player.rect(
      Math.round((r.left - c.left) / scale),
      Math.round((r.top - c.top) / scale),
      Math.round(r.width / scale),
      Math.round(r.height / scale),
    );
  }
}
const player = new PlayerController(
  window.webapis?.avplay,
  window.tizen
    ? undefined
    : (document.getElementById("browser-player") as HTMLVideoElement),
  (active) => {
    try {
      window.webapis?.appcommon?.setScreenSaver(active ? 0 : 1);
    } catch {}
  },
  25000,
  window.tizen ? undefined : new BrowserHls(),
);
function time(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
function updatePlayer() {
  if (player.state === "playing" && !performanceReported && playbackStarted) {
    performanceReported = true;
    if (saved?.mode === "managed")
      void managed
        ?.performance(
          saved.player.accessToken,
          "playback_start",
          Date.now() - playbackStarted,
          "success",
        )
        .catch(() => {});
  }
  if (app.getAttribute("data-state") !== player.state)
    app.setAttribute("data-state", player.state);
  document.getElementById("av-player")!.style.visibility =
    player.item && window.tizen ? "visible" : "hidden";
  document.getElementById("browser-player")!.style.visibility =
    player.item && !window.tizen ? "visible" : "hidden";
  const labels: Record<string, string> = {
    idle: "",
    preparing: t("جارٍ التجهيز…", "Preparing…"),
    playing: "",
    paused: t("متوقف مؤقتاً", "Paused"),
    buffering: t("جارٍ التحميل…", "Buffering…"),
    ended: t("انتهت المشاهدة", "Playback ended"),
    error: t(
      "تعذر تشغيل هذا المصدر. أعد المحاولة أو اختر مصدراً آخر.",
      "This source could not play. Retry or choose another source.",
    ),
  };
  const status = document.getElementById("player-status");
  if (status) status.textContent = labels[player.state];
  const subtitle = document.getElementById("subtitle");
  if (subtitle) subtitle.textContent = player.subtitle;
  const position = document.getElementById("position"),
    duration = document.getElementById("duration"),
    progress = document.getElementById("progress");
  if (position) position.textContent = time(player.position);
  if (duration)
    duration.textContent =
      player.item?.kind === "live"
        ? "LIVE"
        : player.duration
          ? time(player.duration)
          : "--:--";
  if (progress)
    progress.style.width =
      (player.duration && player.item?.kind !== "live"
        ? (player.position / player.duration) * 100
        : 0) + "%";
}
let lastPlayerState = "idle";
player.onchange = () => {
  if (!player.item && repairQueue.length) setTimeout(pumpRepairs, 500);
  if (muted && !player.item)
    setTimeout(() => {
      if (muted && !player.item) setMuted(false);
    }, 0);
  personal?.setPlaybackActive(
    !!player.item && !["idle", "ended", "error"].includes(player.state),
  );
  updatePlayer();
  if (lastPlayerState !== player.state) {
    lastPlayerState = player.state;
    showControls();
  }
};
player.onended = () => {
  checkpoint(true);
  if (player.item?.kind !== "series" || player.item.seriesId !== seriesItem?.id)
    return;
  const episode = episodes.findIndex((x) => x.id === player.item?.id);
  if (episode >= 0 && episode + 1 < episodes.length)
    playEpisode(episodes[episode + 1]);
};
function favorite(key: string) {
  if (!key) return;
  preferences.favorites = preferences.favorites.includes(key)
    ? preferences.favorites.filter((x) => x !== key)
    : preferences.favorites.concat(key).slice(-500);
  persist();
  notify(t("تم تحديث قائمتي", "My List updated"));
  const focus = (document.activeElement as HTMLElement)?.dataset.focus;
  focusKey = focus || "";
  render();
}
function checkpoint(completed = false) {
  const item = player.item;
  if (!item) return;
  if (item.kind !== "live") {
    preferences.resume[itemKey(item)] = completed ? 0 : player.position;
    if (player.duration > 0)
      preferences.lengths[itemKey(item)] = Math.round(player.duration);
    persist();
  }
  if (saved?.mode !== "managed" || !managed || !trackingId) return;
  const watchSeconds = Math.min(120, Math.max(0, Math.floor(watchedSeconds)));
  watchedSeconds -= watchSeconds;
  const sessionTracking = trackingId;
  void managed
    .viewing(saved.player.accessToken, {
      eventId: uuid(),
      kind: item.kind,
      itemId: item.id,
      started: !reportedStart,
      watchSeconds,
      positionMs: Math.floor(player.position),
      ...(player.duration > 0
        ? { durationMs: Math.floor(player.duration) }
        : {}),
      completed,
      platform: "tizen_tv",
    })
    .then(() => {
      if (sessionTracking === trackingId) reportedStart = true;
    })
    .catch(() => {});
}
setInterval(() => {
  const now = Date.now();
  if (player.state === "playing")
    watchedSeconds += Math.min(2, (now - lastWatchTime) / 1000);
  lastWatchTime = now;
}, 1000);
setInterval(() => checkpoint(), 30000);
async function play(item: Item) {
  if (
    !preview &&
    !item.streamUrl &&
    (item.kind !== "series" || item.seriesId)
  ) {
    const run = ++generation;
    busy = true;
    render();
    try {
      item = personal
        ? await personal.resolve(item)
        : await managed!.resolve(
            (saved as Extract<SavedSession, { mode: "managed" }>).player
              .accessToken,
            item,
          );
    } catch (cause) {
      if (run === generation) {
        error = friendly(cause);
        busy = false;
        render();
      }
      return;
    }
    if (run !== generation) return;
    busy = false;
    catalog!.items = mergeItems(catalog!.items, [item]);
  }
  if (item.kind === "series" && !item.streamUrl) {
    await openSeries(item);
    return;
  }
  if (!item.streamUrl) {
    notify(
      t(
        "عناصر المعاينة غير قابلة للتشغيل.",
        "Preview items do not contain playable streams.",
      ),
    );
    return;
  }
  checkpoint();
  programmes = [];
  trackingId = uuid();
  watchedSeconds = 0;
  reportedStart = false;
  playbackStarted = Date.now();
  performanceReported = false;
  preferences.history = [
    itemKey(item),
    ...preferences.history.filter((x) => x !== itemKey(item)),
  ].slice(0, 100);
  savedItems = mergeItems(savedItems, [item], 600);
  persist();
  fullscreen = !(screen === "live" && selectedCategory);
  player.open(item, preferences.resume[itemKey(item)] || 0);
  render();
  if (item.kind === "live") {
    const key = itemKey(item);
    try {
      const result = personal
        ? await personal.epg(item.id)
        : saved?.mode === "managed"
          ? await managed!.epg(saved.player.accessToken, item.id)
          : undefined;
      if (player.item && itemKey(player.item) === key) {
        programmes = result?.programmes || [];
        const epg = document.getElementById("epg");
        if (epg)
          epg.textContent =
            programmes[0]?.title ||
            t("دليل البرامج غير متاح", "Program guide unavailable");
      }
    } catch {}
  }
}
function playEpisode(episode: Episode) {
  void play({
    ...episode,
    kind: "series",
    categoryId: seriesItem?.categoryId,
    logoUrl: seriesItem?.logoUrl,
  });
}
async function openSeries(item: Item) {
  detailReturn = (document.activeElement as HTMLElement)?.dataset.focus || "";
  if (player.item) {
    checkpoint();
    player.stop();
  }
  episodeWindow = 0;
  if (preview) {
    seriesItem = item;
    seriesInfo = {
      genre: t("دراما · غموض", "Drama · Mystery"),
      rating: "8.4",
      year: "2026",
    };
    episodes = Array.from({ length: 14 }, (_, i) => ({
      id: String(i + 1),
      seriesId: item.id,
      title: t("الحلقة ", "Episode ") + ((i % 8) + 1),
      season: i < 8 ? 1 : 2,
      episode: (i % 8) + 1,
      streamUrl: "",
      image: "assets/series.png",
      durationSeconds: 2700 + i * 60,
      description: t(
        "حكاية جديدة تتكشف في هذه الحلقة. بيانات معاينة محلية.",
        "A new chapter unfolds in this episode. Local preview data.",
      ),
    }));
    episodeSeason = continueEpisode()?.season || 1;
    render();
    return;
  }
  const run = ++generation;
  busy = true;
  render();
  try {
    const result = personal
      ? await personal.series(item.id)
      : await managed!.series(
          (saved as Extract<SavedSession, { mode: "managed" }>).player
            .accessToken,
          item.id,
        );
    if (run !== generation) return;
    seriesItem = item;
    seriesInfo = (result as { info?: SeriesInfo }).info;
    episodes = result.episodes;
    episodeSeason = continueEpisode()?.season || episodes[0]?.season || 1;
  } catch (cause) {
    if (run === generation) error = friendly(cause);
  } finally {
    if (run === generation) {
      busy = false;
      render();
    }
  }
}
async function openCategory(
  category: Category,
  more = false,
  previous = false,
) {
  if (player.item && player.item.kind !== "live") {
    checkpoint();
    player.stop();
  }
  const run = ++generation;
  screen = category.kind;
  selectedCategory = category;
  seriesItem = undefined;
  movieItem = undefined;
  fullscreen = false;
  busy = true;
  error = "";
  const oldOffset = offset;
  offset = previous ? Math.max(0, offset - 72) : more ? offset + 72 : 0;
  pageWindow = 0;
  render();
  try {
    const result = preview
      ? {
          ...fixtureCatalog(ar()),
          items: fixtureCatalog(ar()).items.filter(
            (x) => x.kind === category.kind && x.categoryId === category.id,
          ),
          hasMore: false,
        }
      : personal
        ? await personal.page(category.kind, category.id, offset, true)
        : await managed!.catalog(
            (saved as Extract<SavedSession, { mode: "managed" }>).player
              .accessToken,
            category.kind,
            category.id,
            offset,
          );
    if (run !== generation) return;
    catalog = {
      ...catalog!,
      items: mergeItems(
        more
          ? catalog!.items
          : catalog!.items.filter(
              (x) =>
                !(x.kind === category.kind && x.categoryId === category.id),
            ),
        result.items,
      ),
      hasMore: result.hasMore,
    };
    hasMore = !!result.hasMore;
    pageItems = result.items;
    focusKey = result.items[0] ? "item:" + itemKey(result.items[0]) : "";
    void cacheCatalog();
  } catch (cause) {
    if (run === generation) {
      offset = oldOffset;
      error = friendly(cause);
    }
  } finally {
    if (run === generation) {
      busy = false;
      render();
    }
  }
}
async function cacheCatalog() {
  if (!catalog || !saved || !secure.persistent) return;
  try {
    await disk.put(scope, "home", {
      ...catalog,
      items: catalog.items.slice(-profile().windowSize * 6),
    });
  } catch {
    notify(
      t("تعذر حفظ المكتبة بأمان.", "Could not securely cache the library."),
    );
  }
}
async function loadCatalog(initial?: Catalog) {
  const run = ++generation;
  busy = true;
  error = "";
  render();
  try {
    const result =
      initial ||
      (preview
        ? fixtureCatalog(ar())
        : personal
          ? await personal.catalog()
          : await managed!.catalog(
              (saved as Extract<SavedSession, { mode: "managed" }>).player
                .accessToken,
            ));
    if (run !== generation) return;
    const retained = allItems().filter(
      (x) =>
        preferences.favorites.includes(itemKey(x)) ||
        preferences.history.includes(itemKey(x)),
    );
    catalog = {
      ...result,
      items: mergeItems(retained, result.items.slice(0, 900)),
    };
    homeItems = result.items.slice(0, 300);
    screen = "home";
    selectedCategory = undefined;
    heroItem = undefined;
    heroIndex = 0;
    homeTouched = false;
    busy = false;
    render();
    queueWallCovers();
    if (personal && !player.item) {
      homeWarming = true;
      // Movies and series packages alternate, with live rows mixed in after
      // the first few; each warm-up reads only a package's first titles.
      const lite = profile().lite;
      const byKind = (kind: Kind, count: number) =>
        result.categories.filter((x) => x.kind === kind).slice(0, count);
      const movies = byKind("vod", lite ? 2 : 6),
        shows = byKind("series", lite ? 2 : 6),
        channels = byKind("live", lite ? 1 : 2);
      const warm: Category[] = [];
      for (let i = 0; i < Math.max(movies.length, shows.length); i++) {
        if (movies[i]) warm.push(movies[i]);
        if (shows[i]) warm.push(shows[i]);
        if (i === 1) warm.push(...channels);
      }
      if (movies.length < 2 && shows.length < 2) warm.push(...channels);
      for (const category of warm) {
        if (run !== generation || player.item) break;
        try {
          const head = await personal.categoryHead(
            category.kind,
            category.id,
            lite || category.kind === "live" ? 12 : 20,
          );
          if (run !== generation) break;
          catalog.items = mergeItems(catalog.items, head);
          homeItems = mergeItems(homeItems, head, 300);
          refreshHome();
        } catch {
          /* A bad package must not block library entry. */
        }
      }
      homeWarming = false;
      schedulePrime();
    }
    await cacheCatalog();
  } catch (cause) {
    if (run === generation) error = friendly(cause);
  } finally {
    if (run === generation) {
      busy = false;
      render();
    }
  }
}
/** What was typed on the sign-in screen, kept in memory only (never stored)
    so a failed attempt or a tab switch does not wipe it. Cleared on success. */
let connectDraft: Record<string, string> = {};
async function signIn(data: FormData) {
  if (busy) return;
  sessionEpoch++;
  busy = true;
  error = "";
  const submit = app.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (submit) {
    submit.disabled = true;
    submit.textContent = t("جارٍ الاتصال…", "Connecting…");
  }
  try {
    if (connectionTab === "managed") {
      if (!managed) throw new Error("Account configuration missing");
      const session = await managed.signIn(
        String(data.get("email")),
        String(data.get("password")),
      );
      saved = { mode: "managed", ...session };
      personal = undefined;
      selectScope("account:" + session.auth.user.id);
    } else {
      const provider =
        connectionTab === "xtream"
          ? {
              type: "xtream" as const,
              host: String(data.get("host")),
              username: String(data.get("username")),
              password: String(data.get("password")),
            }
          : { type: "m3u" as const, url: String(data.get("url")) };
      const connect = async (source: Provider) => {
        const candidate = new PersonalClient(source);
        selectScope(await providerScope(candidate.provider));
        personal = new PersonalClient(candidate.provider, disk, scope);
        catalog = await personal.catalog();
      };
      try {
        await connect(provider);
      } catch (cause) {
        // A pasted https:// link the provider only serves over http (phones
        // often add the "s" when copying): try once over http; the working
        // version is the one saved.
        const fallback = cleartextProvider(provider);
        const schemeShaped =
          !(cause instanceof HttpError) || (cause.status >= 520 && cause.status <= 530);
        if (!fallback || !schemeShaped) throw cause;
        await connect(fallback);
      }
      saved = { mode: "personal", provider: personal!.provider };
    }
    await secure.set("nova-session", saved);
    connectDraft = {};
    localStorage.removeItem("nova-tv-forgotten");
    scheduleSessions();
    busy = false;
    await loadCatalog(personal ? catalog : undefined);
  } catch (cause) {
    error = friendly(cause);
    busy = false;
    render();
  }
}
function scheduleSessions() {
  if (heartbeatTimer) clearTimeout(heartbeatTimer);
  if (refreshTimer) clearTimeout(refreshTimer);
  if (saved?.mode !== "managed" || !managed) return;
  const epoch = sessionEpoch;
  const heartbeat = async () => {
    if (saved?.mode !== "managed" || epoch !== sessionEpoch) return;
    let delay = 30000;
    try {
      const result = await managed!.heartbeat(saved.player.accessToken);
      // A reply without a usable interval keeps the 30 s default (NaN would
      // make setTimeout fire immediately, in a loop).
      delay = Math.max(5, Number(result?.nextHeartbeatInSeconds) || 30) * 1000;
    } catch (cause) {
      if (cause instanceof HttpError && [401, 403].includes(cause.status)) {
        await refreshSession();
      }
    }
    if (saved?.mode === "managed" && epoch === sessionEpoch)
      heartbeatTimer = setTimeout(heartbeat, delay);
  };
  heartbeatTimer = setTimeout(heartbeat, 5000);
  const refreshDelay = Math.max(
    5000,
    new Date(saved.player.expiresAt).getTime() - Date.now() - 60000,
  );
  refreshTimer = setTimeout(() => void refreshSession(), refreshDelay);
}
let refreshing: Promise<void> | undefined;
function refreshSession(): Promise<void> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    if (saved?.mode !== "managed" || !managed) return;
    const epoch = sessionEpoch;
    const original = saved;
    try {
      const updated = await managed.refresh(original.auth, original.player);
      if (epoch !== sessionEpoch || saved !== original) return;
      saved = { mode: "managed", ...updated };
      await secure.set("nova-session", saved);
      if (epoch === sessionEpoch) scheduleSessions();
    } catch (cause) {
      if (epoch !== sessionEpoch) return;
      if (
        cause instanceof HttpError &&
        [400, 401, 403].includes(cause.status)
      ) {
        checkpoint();
        player.stop();
        saved = undefined;
        localStorage.setItem("nova-tv-forgotten", "1");
        secure.remove("nova-session");
        secure.remove("nova-catalog");
        screen = "connect";
        catalog = undefined;
        error = friendly(cause);
        render();
      } else {
        notify(friendly(cause));
        refreshTimer = setTimeout(() => void refreshSession(), 30000);
      }
    }
  })().finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}
async function searchCatalog() {
  const query = searchQuery.trim();
  const run = ++searchRun;
  if (!query) {
    searchBusy = false;
    searchItems = [];
    render();
    return;
  }
  if (preview) {
    searchItems = allItems().filter((x) =>
      (x.title + " " + (x.description || ""))
        .toLowerCase()
        .includes(query.toLowerCase()),
    );
    render();
    return;
  }
  if (personal && player.item) {
    notify(
      t(
        "أوقف المشاهدة قبل البحث في المصدر الشخصي.",
        "Stop playback before searching your personal source.",
      ),
    );
    return;
  }
  try {
    searchBusy = true;
    render();
    const result = personal
      ? {
          items: await personal.search(
            query,
            () => run === searchRun && screen === "search",
          ),
        }
      : await managed!.catalog(
          (saved as Extract<SavedSession, { mode: "managed" }>).player
            .accessToken,
          undefined,
          undefined,
          0,
          query,
        );
    if (run !== searchRun || screen !== "search") return;
    searchBusy = false;
    searchItems = result.items;
    catalog!.items = mergeItems(catalog!.items, result.items);
    render();
  } catch (cause) {
    if (run === searchRun && screen === "search") {
      searchBusy = false;
      notify(friendly(cause));
      render();
    }
  }
}
async function logout() {
  checkpoint();
  player.stop();
  generation++;
  sessionEpoch++;
  const previous = saved;
  const previousScope = scope;
  saved = undefined;
  localStorage.setItem("nova-tv-forgotten", "1");
  if (previous?.mode === "managed" && managed) {
    try {
      await managed.logout(previous.auth);
    } catch {
      notify(
        t(
          "تم الخروج محلياً. تعذر تأكيد إلغاء الجلسة عن بُعد.",
          "Signed out locally. Remote session revocation could not be confirmed.",
        ),
      );
    }
  }
  if (heartbeatTimer) clearTimeout(heartbeatTimer);
  if (refreshTimer) clearTimeout(refreshTimer);
  try {
    await disk.clear(previousScope);
  } catch {
    notify(
      t(
        "تعذر إزالة ذاكرة المكتبة. تبقى البيانات مشفرة.",
        "Catalog cache could not be removed. Stored data remains encrypted.",
      ),
    );
  }
  secure.remove("nova-session");
  secure.remove("nova-catalog");
  localStorage.removeItem("nova-tv-covers:" + previousScope);
  localStorage.removeItem("nova-tv-art:" + previousScope);
  localStorage.removeItem("nova-tv-posters:" + previousScope);
  localStorage.removeItem("nova-tv-logos:" + previousScope);
  posterFix = {};
  heroArt = {};
  savedCovers = {};
  saved = undefined;
  personal = undefined;
  catalog = undefined;
  savedItems = [];
  scope = "";
  primedCovers.clear();
  navigationMemory.clear();
  preferences.favorites = [];
  preferences.history = [];
  preferences.resume = {};
  preferences.lengths = {};
  persist();
  screen = "connect";
  fullscreen = false;
  seriesItem = undefined;
  movieItem = undefined;
  selectedCategory = undefined;
  busy = false;
  render();
}
function back() {
  if (app.querySelector(".modal")) {
    render();
    return;
  }
  if (fullscreen) {
    fullscreen = false;
    if (!(screen === "live" && selectedCategory)) {
      checkpoint();
      player.stop();
    }
    render();
  } else if (movieItem) {
    movieItem = undefined;
    focusKey = detailReturn;
    render();
  } else if (seriesItem) {
    seriesItem = undefined;
    focusKey = detailReturn;
    render();
  } else if (selectedCategory) {
    checkpoint();
    player.stop();
    selectedCategory = undefined;
    render();
  } else if (screen !== "home" && screen !== "connect") navigate("home");
  else showExit();
}
function showExit() {
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.innerHTML =
    '<div class="modal-card">' +
    brand() +
    "<h2>" +
    t("هل تريد مغادرة ⁦+Nova⁩؟", "Leave +Nova?") +
    "</h2><p>" +
    t("يمكنك العودة في أي وقت، مكتبتك تبقى جاهزة.", "Come back any time, your library stays ready.") +
    '</p><div class="modal-actions">' +
    button(t("البقاء", "Stay"), "cancel", "", "pill gold") +
    button(t("خروج", "Exit"), "exit") +
    "</div></div>";
  app.appendChild(modal);
  modal.querySelector<HTMLButtonElement>("button")?.focus();
}
let fill = false;
/* Mute. On the TV this is the system mute, so it is always released when
   playback ends or the app is hidden: the app never leaves the TV silent. */
let muted = false;
function setMuted(next: boolean) {
  muted = next;
  const video = document.getElementById("browser-player") as HTMLVideoElement;
  video.muted = next;
  try {
    window.tizen?.tvaudiocontrol?.setMute(next);
  } catch {}
  app.classList.toggle("muted", next);
}
function changeChannel(direction: number) {
  if (player.item?.kind !== "live") return;
  const channels = pageItems.filter((x) => x.kind === "live");
  const index = channels.findIndex((x) => x.id === player.item?.id);
  if (index < 0 || !channels.length) return;
  const expanded = fullscreen;
  void play(
    channels[(index + direction + channels.length) % channels.length],
  ).then(() => {
    fullscreen = expanded;
    render();
  });
}
async function action(actionName: string, value: string) {
  switch (actionName) {
    case "back":
      back();
      break;
    case "navigate":
      navigate(value as Screen);
      break;
    case "tab":
      if (busy) break;
      connectionTab = value;
      error = "";
      render();
      break;
    case "open": {
      const item = allItems().find((x) => itemKey(x) === value);
      if (item?.kind === "vod" && !openDirect) await openMovie(item);
      else if (item) await play(item);
      break;
    }
    case "play-movie":
      if (movieItem) {
        if (value === "start") preferences.resume[itemKey(movieItem)] = 0;
        await play(movieItem);
      }
      break;
    case "category": {
      const category = catalog?.categories.find(
        (x) => x.kind + ":" + x.id === value,
      );
      if (category) await openCategory(category);
      break;
    }
    case "more":
      if (selectedCategory && !busy) {
        if (pageWindow + profile().windowSize < pageItems.length) {
          pageWindow += profile().windowSize;
          focusKey = "content-entry";
          render();
        } else await openCategory(selectedCategory, true);
      }
      break;
    case "packages-next":
      packageWindows.set(
        screen,
        (packageWindows.get(screen) || 0) + profile().windowSize,
      );
      focusKey = "content-entry";
      render();
      break;
    case "packages-previous":
      packageWindows.set(
        screen,
        Math.max(0, (packageWindows.get(screen) || 0) - profile().windowSize),
      );
      focusKey = "content-entry";
      render();
      break;
    case "previous-page":
      if (selectedCategory && !busy) {
        if (pageWindow > 0) {
          pageWindow = Math.max(0, pageWindow - profile().windowSize);
          focusKey = "content-entry";
          render();
        } else await openCategory(selectedCategory, false, true);
      }
      break;
    case "favorite":
      favorite(value);
      break;
    case "episode": {
      const episode = episodes.find((x) => x.id === value);
      if (episode) playEpisode(episode);
      break;
    }
    case "season":
      episodeSeason = Number(value);
      episodeWindow = 0;
      render();
      break;
    case "episodes-next":
      episodeWindow += profile().windowSize;
      focusKey = "content-entry";
      render();
      break;
    case "episodes-previous":
      episodeWindow = Math.max(0, episodeWindow - profile().windowSize);
      focusKey = "content-entry";
      render();
      break;
    case "language":
      if (value && value === preferences.language) break;
      preferences.language = ar() ? "en" : "ar";
      persist();
      if (preview) {
        catalog = fixtureCatalog(ar());
        homeItems = catalog.items;
      }
      heroItem = undefined;
      heroIndex = 0;
    heroIndex = 0;
      render();
      break;
    case "performance":
      if (value && value === preferences.performance) break;
      preferences.performance =
        value === "auto" || value === "lite" || value === "full"
          ? value
          : preferences.performance === "auto"
          ? "lite"
          : preferences.performance === "lite"
            ? "full"
            : "auto";
      persist();
      pageWindow = 0;
      episodeWindow = 0;
      packageWindows.clear();
      disk.configure(
        profile().cachePages,
        (profile().lite ? 12 : 24) * 1024 * 1024,
      );
      render();
      break;
    case "reduced":
      if (value && (value === "on") === preferences.reduced) break;
      preferences.reduced = !preferences.reduced;
      persist();
      render();
      break;
    case "refresh":
      if (player.item) {
        checkpoint();
        player.stop();
      }
      primeRequests.clear();
      await personal?.invalidate();
      await loadCatalog();
      break;
    case "logout":
      await logout();
      break;
    case "expand":
      if (player.item) {
        fullscreen = true;
        render();
      }
      break;
    case "collapse":
      back();
      break;
    case "stop":
      checkpoint();
      player.stop();
      fullscreen = false;
      render();
      break;
    case "toggle":
      player.toggle();
      break;
    case "rewind":
      player.seek(-15000);
      break;
    case "forward":
      player.seek(15000);
      break;
    case "previous-channel":
      changeChannel(-1);
      break;
    case "next-channel":
      changeChannel(1);
      break;
    case "retry":
      player.retry();
      break;
    case "aspect":
      fill = !fill;
      player.aspect(fill);
      render();
      break;
    case "mute":
      setMuted(!muted);
      render();
      break;
    case "next-episode": {
      const next = playingEpisode().next;
      if (next) playEpisode(next);
      break;
    }
    case "tracks": {
      const tracks = player.tracks();
      if (!tracks.length) {
        notify(
          t(
            "اختيار المسارات غير متاح لهذا المصدر.",
            "Track selection unavailable for this source.",
          ),
        );
        break;
      }
      const modal = document.createElement("div");
      modal.className = "modal";
      modal.innerHTML =
        '<div class="modal-card"><h2>' +
        t("الصوت والترجمة", "Audio and subtitles") +
        '</h2><div class="modal-list">' +
        tracks
          .filter((x) => x.type === "AUDIO" || x.type === "TEXT")
          .map((x) =>
            button(
              escape(
                x.type === "AUDIO"
                  ? t("صوت ", "Audio ")
                  : t("ترجمة ", "Subtitle "),
              ) + x.index,
              "track",
              x.type + ":" + x.index,
              "pill option",
            ),
          )
          .join("") +
        button(t("إيقاف الترجمة", "Subtitles off"), "subtitles-off", "", "pill option") +
        "</div>" +
        button(t("إغلاق", "Close"), "cancel", "", "pill gold") +
        "</div>";
      app.appendChild(modal);
      modal.querySelector<HTMLButtonElement>("button")?.focus();
      break;
    }
    case "track": {
      const [type, index] = value.split(":");
      player.track(type, Number(index));
      notify(t("تم اختيار المسار", "Track selected"));
      break;
    }
    case "subtitles-off":
      player.subtitlesOff();
      break;
    case "cancel":
      render();
      break;
    case "exit":
      if (muted) setMuted(false);
      checkpoint();
      player.stop();
      try {
        window.tizen?.application?.getCurrentApplication().exit();
      } catch {}
      if (!window.tizen) render();
      break;
  }
}
app.addEventListener("click", (event) => {
  const element = (event.target as HTMLElement).closest<HTMLElement>(
    "[data-action]",
  );
  openDirect = !!element?.hasAttribute("data-direct");
  if (element)
    void action(element.dataset.action!, element.dataset.value || "").catch(
      (cause) => notify(friendly(cause)),
    );
});
/* Package covers. Xtream categories have no artwork, so a cover is the first
   poster of the package (TvActivity.primePackageCover): visible tiles are
   primed two at a time, never during playback, and each result (including
   "no artwork") is remembered per account so a package is fetched once. */
let primeTimer: ReturnType<typeof setTimeout> | undefined;
let savedCovers: Record<string, string> = {};
function loadCovers() {
  try {
    savedCovers = JSON.parse(
      localStorage.getItem("nova-tv-covers:" + scope) || "{}",
    );
  } catch {
    savedCovers = {};
  }
}
function rememberCover(key: string, url: string) {
  savedCovers[key] = storableArt(url) || "";
  const keys = Object.keys(savedCovers);
  if (keys.length > 800) delete savedCovers[keys[0]];
  try {
    localStorage.setItem("nova-tv-covers:" + scope, JSON.stringify(savedCovers));
  } catch {}
}
function schedulePrime() {
  if (primeTimer) clearTimeout(primeTimer);
  primeTimer = setTimeout(primeVisible, 300);
}
/** Covers still to fetch in the background once Home has loaded: the first
    rows of each section's wall, so walls usually open fully covered. */
let coverBacklog: string[] = [];
function queueWallCovers() {
  // Light mode (older TVs): covers only for the wall on screen.
  if (profile().lite) return;
  // Interleaved (movies, series, live, …) so every wall's first rows fill
  // early.
  const lists = (["vod", "series", "live"] as Kind[]).map((kind) =>
    (catalog?.categories || [])
      .filter((x) => x.kind === kind)
      .map((x) => kind + ":" + x.id),
  );
  coverBacklog = [];
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let i = 0; i < longest; i++)
    for (const list of lists) if (list[i]) coverBacklog.push(list[i]);
  schedulePrime();
}
function primeVisible() {
  primeTimer = undefined;
  if (preview || player.item || preferences.reduced || !catalog) return;
  // Account: a saved "no artwork" is not trusted (older builds read only one
  // title); it is asked again once per session.
  const known = (key: string) =>
    (key in savedCovers && (savedCovers[key] !== "" || saved?.mode !== "managed")) ||
    categoryCovers.has(key) ||
    primeRequests.has(key);
  const view = canvas.getBoundingClientRect();
  const active = document.activeElement;
  // Tiles on this screen first (focused, then by distance from the viewport),
  // then the background backlog.
  const keys = Array.from(app.querySelectorAll<HTMLElement>(".package"))
    .filter((element) => !known(element.dataset.value!))
    .map((element) => {
      const r = element.getBoundingClientRect();
      const dy = r.top > view.bottom ? r.top - view.bottom : r.bottom < view.top ? view.top - r.bottom : 0;
      const dx = r.left > view.right ? r.left - view.right : r.right < view.left ? view.left - r.right : 0;
      return [element === active ? -1 : dy * 2 + dx, element.dataset.value!] as [number, string];
    })
    // Light mode primes only tiles actually on screen.
    .filter((x) => !profile().lite || x[0] <= 0)
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1]);
  coverBacklog = coverBacklog.filter((key) => !known(key));
  const limit = profile().lite ? 1 : saved?.mode === "managed" ? 2 : 3;
  for (const key of keys) {
    if (primeSlots >= limit) break;
    if (!known(key)) primeCategory(key);
  }
  // Playlist covers are tiny streamed reads (stopped at the first poster or
  // logo), so four may run together.
  // The background queue waits while Home loads its rows from the same
  // provider, so the two never compete for its connections.
  for (const key of homeWarming ? [] : coverBacklog) {
    if (primeSlots >= (profile().lite ? 1 : saved?.mode === "managed" ? 2 : 4)) break;
    if (!known(key)) primeCategory(key);
  }
}
/** Warm the browser cache with the cover image of the first screen of the
    Movies and Series walls (16 each), so they paint from cache when opened.
    A no-cors fetch stores the bytes without decoding them. Full mode only. */
const warmedCovers = new Set<string>();
const primeFailures = new Map<string, number>();
function warmCover(key: string, image: string) {
  if (profile().lite || preferences.reduced || player.item) return;
  const [kind, id] = key.split(":");
  if (kind !== "vod" && kind !== "series") return;
  const wall = (catalog?.categories || []).filter((x) => x.kind === kind);
  if (wall.findIndex((x) => x.id === id) >= 16) return;
  const url = artworkUrl(image, false);
  if (!url || warmedCovers.has(url) || typeof fetch === "undefined") return;
  warmedCovers.add(url);
  fetch(url, { mode: "no-cors", credentials: "omit" }).catch(() => {});
}
function primeCategory(key: string) {
  const category = catalog?.categories.find((x) => x.kind + ":" + x.id === key);
  const firstArt = (page: Catalog) =>
    page.items.map((x) => x.logoUrl).find((x) => safeArtwork(x)) || "";
  // Playlists: read only the start of the package list (streamed, stopped at
  // the first poster or logo); an undecided case uses the full-page path.
  const client = personal;
  const task: Promise<string> | undefined = !category
    ? undefined
    : client
      ? client.categoryCover(category.kind, category.id).then((found) =>
          found !== undefined
            ? found
            : client
                .page(category.kind, category.id, 0, false, false)
                .then(firstArt),
        )
      : saved?.mode === "managed"
        ? managed!
            // A dozen titles: small, and the first one often has no poster.
            // The API caches this page separately (its key includes the limit).
            .catalog(saved.player.accessToken, category.kind, category.id, 0, undefined, 12)
            .then(firstArt)
        : undefined;
  if (!task) return;
  const run = generation,
    owner = scope;
  primeRequests.add(key);
  primeSlots++;
  void task
    .then((image) => {
      if (owner !== scope || !catalog) return;
      if (image || saved?.mode !== "managed") rememberCover(key, image);
      if (image) {
        primedCovers.set(key, image);
        categoryCovers.set(key, image);
        warmCover(key, image);
        if (!preferences.reduced) {
          for (const tile of Array.from(
            app.querySelectorAll<HTMLElement>(".package"),
          ))
            if (tile.dataset.value === key) {
              const target = tile.querySelector<HTMLImageElement>("img");
              if (target && !target.getAttribute("src"))
                target.dataset.src = artworkUrl(image, profile().lite)!;
            }
          images.refresh(app);
        }
      }
    })
    .catch((cause) => {
      // Cancelled by playback: retry when it stops. A refused sign-in stops
      // for good; any other failure (a busy provider or server, a timeout) is
      // retried with a growing pause, never dropped until the next refresh.
      if (cause instanceof HttpError && [401, 403].includes(cause.status)) return;
      if (player.item) {
        primeRequests.delete(key);
        return;
      }
      const tries = (primeFailures.get(key) || 0) + 1;
      primeFailures.set(key, tries);
      setTimeout(() => {
        primeRequests.delete(key);
        schedulePrime();
      }, Math.min(tries * 15000, 120000));
    })
    .finally(() => {
      primeSlots--;
      schedulePrime();
    });
}
app.addEventListener("focusin", (event) => {
  const element = event.target as HTMLElement;
  app
    .querySelector(".sidebar")
    ?.classList.toggle("expanded", !!element.closest(".sidebar") || pointerInSidebar);
  if (heroTimer) clearTimeout(heroTimer);
  if (element.dataset.action === "category") schedulePrime();
});
let heldEnter:
  | {
      element: HTMLElement;
      consumed: boolean;
      timer: ReturnType<typeof setTimeout>;
    }
  | undefined;
function cancelHeldEnter() {
  if (heldEnter) clearTimeout(heldEnter.timer);
  heldEnter = undefined;
}
document.addEventListener("keyup", (event) => {
  if (event.key !== "Enter" && event.keyCode !== 13) return;
  if (!heldEnter) return;
  event.preventDefault();
  const held = heldEnter;
  cancelHeldEnter();
  if (
    !held.consumed &&
    held.element.isConnected &&
    document.activeElement === held.element
  )
    held.element.click();
});
document.addEventListener("keydown", (event) => {
  const codes: Record<number, string> = {
    37: "ArrowLeft",
    38: "ArrowUp",
    39: "ArrowRight",
    40: "ArrowDown",
    13: "Enter",
    10009: "Back",
    415: "MediaPlay",
    19: "MediaPause",
    10252: "MediaPlayPause",
    413: "MediaStop",
    412: "MediaRewind",
    417: "MediaFastForward",
    403: "Favorite",
    427: "ChannelUp",
    428: "ChannelDown",
  };
  const key = codes[event.keyCode] || event.key;
  const active = document.activeElement as HTMLElement;
  if (key !== "Enter") cancelHeldEnter();
  if (fullscreen && (key === "Enter" || key.startsWith("Arrow"))) {
    const hidden = app
      .querySelector(".full-player")
      ?.classList.contains("controls-hidden");
    showControls();
    if (hidden) {
      event.preventDefault();
      return;
    }
  }
  if (key === "Back" || key === "Escape") {
    event.preventDefault();
    back();
    return;
  }
  if (
    active?.tagName === "INPUT" &&
    ["ArrowLeft", "ArrowRight", "Enter"].includes(key)
  )
    return;
  if (key === "Enter" && active?.dataset.action === "open" && !fullscreen) {
    event.preventDefault();
    if (!heldEnter) {
      heldEnter = {
        element: active,
        consumed: false,
        timer: setTimeout(() => {
          if (!heldEnter) return;
          heldEnter.consumed = true;
          if (document.activeElement === active)
            favorite(active.dataset.value || "");
        }, 650),
      };
    }
    return;
  }
  // Carousel: Right past "My List" = next slide, Left before "Play" = previous.
  if ((key === "ArrowLeft" || key === "ArrowRight") && active?.closest(".slide")) {
    const forward = (key === "ArrowRight") !== ar();
    if (forward && active.classList.contains("slide-list")) {
      event.preventDefault();
      showSlide(heroIndex + 1, "play");
      return;
    }
    if (!forward && active.classList.contains("slide-play") && heroIndex > 0) {
      event.preventDefault();
      showSlide(heroIndex - 1, "list");
      return;
    }
  }
  if (
    (key === "ArrowLeft" || key === "ArrowRight") &&
    active?.classList.contains("scrubber")
  ) {
    event.preventDefault();
    player.seek(key === "ArrowRight" ? 10000 : -10000);
    return;
  }
  if (key.startsWith("Arrow")) homeTouched = true;
  if (key.startsWith("Arrow")) {
    const modal = app.querySelector(".modal");
    let elements = modal
      ? Array.from(modal.querySelectorAll<HTMLElement>("button"))
      : focusables();
    // Like Android TV, the sidebar is entered sideways only: Up/Down at the
    // edge of the content stays put instead of jumping into the menu.
    if ((key === "ArrowUp" || key === "ArrowDown") && !active?.closest(".sidebar"))
      elements = elements.filter((x) => !x.closest(".sidebar"));
    const next = moveFocus(elements, active, key);
    if (next) {
      event.preventDefault();
      next.focus();
      const content = next.closest<HTMLElement>(".content");
      if (content && next.closest(".hero, .series-summary")) content.scrollTop = 0;
      else next.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  } else if (
    key === "MediaPlayPause" ||
    (key === "MediaPlay" && player.state === "paused") ||
    (key === "MediaPause" && player.state !== "paused")
  ) {
    event.preventDefault();
    player.toggle();
  } else if (key === "MediaStop") {
    event.preventDefault();
    void action("stop", "");
  } else if (key === "ChannelUp" || key === "ChannelDown") {
    event.preventDefault();
    changeChannel(key === "ChannelUp" ? 1 : -1);
  } else if (key === "MediaRewind" || key === "MediaFastForward") {
    event.preventDefault();
    player.seek(key === "MediaRewind" ? -15000 : 15000);
  } else if (
    key === "Favorite" ||
    key === "Menu" ||
    (event.key.toLowerCase() === "f" && active.tagName !== "INPUT")
  ) {
    event.preventDefault();
    if (active.dataset.value?.match(/^(live|vod|series):/))
      favorite(active.dataset.value);
  }
});
app.addEventListener(
  "error",
  (event) => {
    const target = event.target as HTMLImageElement;
    if (target.tagName !== "IMG" || !target.src) return;
    brokenArt.add(target.src);
    const card = target.closest<HTMLElement>(".card[data-value]");
    if (card) queueRepair(card.dataset.value!);
    if (artCleanup) clearTimeout(artCleanup);
    artCleanup = setTimeout(() => {
      artCleanup = undefined;
      refreshHome();
    }, 1200);
  },
  true,
);
app.addEventListener(
  "load",
  (event) => {
    const target = event.target as HTMLElement;
    if (target.tagName === "IMG") target.parentElement?.classList.add("loaded");
  },
  true,
);
let pointerInSidebar = false;
function pointerSidebar(inside: boolean) {
  pointerInSidebar = inside;
  app
    .querySelector(".sidebar")
    ?.classList.toggle(
      "expanded",
      inside || !!document.activeElement?.closest(".sidebar"),
    );
}
app.addEventListener("mouseover", (event) => {
  const inside = !!(event.target as HTMLElement).closest(".sidebar");
  if (inside !== pointerInSidebar) pointerSidebar(inside);
});
app.addEventListener("mouseleave", () => pointerSidebar(false));
app.addEventListener("mousemove", () => {
  if (fullscreen) showControls();
});
setInterval(() => {
  if (
    screen !== "home" ||
    !profile().rotateHero ||
    !document.activeElement?.closest(".hero") ||
    fullscreen ||
    (app.querySelector<HTMLElement>(".content")?.scrollTop || 0) > 200
  )
    return;
  showSlide(heroIndex + 1);
}, 7000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (muted) setMuted(false);
    cancelHeldEnter();
    checkpoint();
    player.stop();
    fullscreen = false;
  } else {
    if (saved?.mode === "managed") void refreshSession();
    render();
  }
});
window.addEventListener("pagehide", () => {
  if (muted) setMuted(false);
  checkpoint();
  player.stop();
});
window.addEventListener("resize", () => {
  resize();
  resizePlayer();
});
async function boot() {
  resize();
  registerKeys();
  if (saved) {
    if (saved.mode === "personal") {
      const provider = saved.provider;
      selectScope(await providerScope(provider));
      personal = new PersonalClient(provider, disk, scope);
    } else selectScope("account:" + saved.auth.user.id);
    const cache = await disk.get<Catalog>(scope, "home");
    if (cache) {
      catalog = cache;
      homeItems = cache.items.slice(0, 300);
      screen = "home";
    }
    render();
    if (saved.mode === "managed") await refreshSession();
    if (saved) {
      scheduleSessions();
      await loadCatalog();
    }
  } else render();
}
void boot().catch(() => {
  error = t(
    "تعذر بدء التطبيق. حاول إعادة تشغيله.",
    "Unable to start the application. Try restarting it.",
  );
  render();
});
