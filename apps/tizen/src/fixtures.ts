import type { Catalog, Item } from "./domain.ts";
// Sanitized offline fixtures. Explicit preview only; never stand in for a real session.
const titles = [
  "Beyond the Horizon",
  "The Last Journey",
  "City of Stars",
  "Nightfall",
  "Ocean Stories",
  "The Golden Hour",
  "Hidden Worlds",
  "Northern Lights",
  "A New Beginning",
  "The Silent Forest",
  "World of Tomorrow",
  "The Long Road",
];
const arabic = [
  "ما وراء الأفق",
  "الرحلة الأخيرة",
  "مدينة النجوم",
  "عند الغروب",
  "حكايات المحيط",
  "الساعة الذهبية",
  "عوالم خفية",
  "أضواء الشمال",
  "بداية جديدة",
  "الغابة الصامتة",
  "عالم الغد",
  "الطريق الطويل",
];
export function fixtureCatalog(ar: boolean): Catalog {
  const items: Item[] = titles.map((title, index) => ({
    id: String(index + 1),
    title: ar ? arabic[index] : title,
    kind: "vod",
    categoryId: "cinema",
    year: String(2026 - (index % 4)),
    description: ar
      ? "اكتشف حكاية جديدة مع نوفا. بيانات معاينة محلية."
      : "Discover a new story with Nova. Local preview data.",
    logoUrl: "assets/movies.png",
  }));
  items.push(
    ...Array.from({ length: 8 }, (_, i): Item => ({
      id: String(i + 1),
      title: (ar ? "قناة نوفا " : "Nova Channel ") + (i + 1),
      kind: "live",
      categoryId: "world",
      logoUrl: "assets/live.png",
    })),
  );
  items.push(
    ...Array.from({ length: 8 }, (_, i): Item => ({
      id: String(i + 1),
      title: (ar ? "حكايات نوفا " : "Nova Stories ") + (i + 1),
      kind: "series",
      categoryId: "stories",
      logoUrl: "assets/series.png",
    })),
  );
  return {
    provider: "preview",
    fetchedAt: "2026-09-26T00:00:00Z",
    categories: [
      {
        id: "cinema",
        name: ar ? "أفلام مختارة" : "Selected movies",
        kind: "vod",
      },
      {
        id: "world",
        name: ar ? "حول العالم" : "Around the world",
        kind: "live",
      },
      {
        id: "stories",
        name: ar ? "حكايات ومسلسلات" : "Stories and series",
        kind: "series",
      },
    ],
    items,
    rails: {
      latest: items.slice(0, 10),
      trending: items.slice(2, 12),
      recommended: items.slice(1, 9),
      popularLive: items.filter((x) => x.kind === "live"),
    },
  };
}
