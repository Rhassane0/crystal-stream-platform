import { safeArtwork } from "./domain.ts";
export function artworkUrl(
  value: string | undefined,
  lite: boolean,
  hero = false,
  /** Full-width landscape backdrop (hero): the largest supported size. */
  wide = false,
): string | undefined {
  if (value?.startsWith("assets/")) return value;
  const safe = safeArtwork(value);
  if (!safe) return undefined;
  const url = new URL(safe);
  // Only resize providers with a documented size-path contract. Signed/other URLs stay intact.
  if (
    url.hostname === "image.tmdb.org" &&
    !url.search &&
    !url.pathname.endsWith(".svg")
  )
    url.pathname = url.pathname.replace(
      /^\/t\/p\/[^/]+\//,
      "/t/p/" +
        (wide
          ? lite
            ? "w780"
            : "w1280"
          : hero
            ? "w780"
            : lite
              ? "w342"
              : "w500") +
        "/",
    );
  return url.href;
}

/**
 * Near-screen artwork loader. Cards live inside scroll containers (the page
 * and every horizontal rail), which clip an IntersectionObserver's margin, so
 * distance is measured directly: images within `reach` screens of the visible
 * canvas load nearest-first, `concurrency` at a time. URLs that already loaded
 * are assigned immediately on the next render, so switching screens shows
 * cached covers without re-queueing them.
 */
export class ArtworkLoader {
  private active = new Map<HTMLImageElement, () => void>();
  private loaded = new Set<string>();
  private scheduled = false;
  private root?: HTMLElement;
  constructor(
    private concurrency = 4,
    private reach = 1,
  ) {
    document.addEventListener("scroll", () => this.schedule(), true);
    window.addEventListener("resize", () => this.schedule());
  }
  configure(concurrency: number, reach: number) {
    this.concurrency = concurrency;
    this.reach = reach;
    this.schedule();
  }
  refresh(root: HTMLElement) {
    this.root = root;
    for (const [img, done] of this.active)
      if (!img.isConnected) {
        // Cancelled mid-load (its screen was replaced or parked): queue it
        // again so it loads if that screen comes back.
        img.removeAttribute("src");
        if (img.dataset.loading) img.dataset.src = img.dataset.loading;
        done();
      }
    for (const img of Array.from(
      root.querySelectorAll<HTMLImageElement>("img[data-src]"),
    ))
      if (this.loaded.has(img.dataset.src!)) {
        img.src = img.dataset.src!;
        delete img.dataset.src;
      }
    this.schedule();
  }
  private schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    requestAnimationFrame(() => {
      this.scheduled = false;
      this.pump();
    });
  }
  private pump() {
    const free = this.concurrency - this.active.size;
    if (free <= 0 || !this.root) return;
    const width = innerWidth,
      height = innerHeight;
    const candidates: [number, HTMLImageElement][] = [];
    for (const img of Array.from(
      this.root.querySelectorAll<HTMLImageElement>("img[data-src]"),
    )) {
      if (this.active.has(img)) continue;
      const r = img.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const dx = r.left > width ? r.left - width : r.right < 0 ? -r.right : 0;
      const dy = r.top > height ? r.top - height : r.bottom < 0 ? -r.bottom : 0;
      if (dx > width * this.reach || dy > height * this.reach) continue;
      candidates.push([dy * 2 + dx, img]);
    }
    candidates.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < candidates.length && i < free; i++)
      this.start(candidates[i][1]);
  }
  private start(img: HTMLImageElement) {
    const url = img.dataset.src!;
    delete img.dataset.src;
    img.dataset.loading = url;
    let timer: ReturnType<typeof setTimeout>;
    const done = () => {
      if (!this.active.delete(img)) return;
      delete img.dataset.loading;
      clearTimeout(timer);
      img.onload = img.onerror = null;
      this.schedule();
    };
    this.active.set(img, done);
    img.onload = () => {
      this.loaded.add(url);
      if (this.loaded.size > 1500)
        this.loaded.delete(this.loaded.values().next().value!);
      done();
    };
    img.onerror = () => {
      img.style.visibility = "hidden";
      done();
    };
    timer = setTimeout(() => {
      img.removeAttribute("src");
      img.style.visibility = "hidden";
      done();
    }, 12000);
    img.decoding = "async";
    img.src = url;
  }
}
