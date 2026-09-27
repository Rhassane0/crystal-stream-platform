export type CatalogItemKind = 'live' | 'vod' | 'series';

export interface CatalogCategory {
  id: string;
  name: string;
  kind: CatalogItemKind;
  itemCount?: number;
  /** First artwork in the package, so apps can show package covers without
      loading every package. */
  coverUrl?: string;
}

export interface CatalogItem {
  id: string;
  title: string;
  kind: CatalogItemKind;
  categoryId?: string;
  streamUrl?: string;
  logoUrl?: string;
  description?: string;
  year?: string;
}

export interface CatalogSnapshot {
  provider: 'xtream' | 'm3u';
  fetchedAt: Date;
  categories: CatalogCategory[];
  items: CatalogItem[];
  stale?: boolean;
  offset?: number;
  limit?: number;
  total?: number;
  hasMore?: boolean;
  rails?: CatalogRails;
}

export interface CatalogRails {
  trending: CatalogItem[];
  latest: CatalogItem[];
  recommended: CatalogItem[];
  popularLive: CatalogItem[];
}

export interface CatalogEpisode {
  id: string;
  seriesId: string;
  title: string;
  season: number;
  episode: number;
  streamUrl: string;
  containerExtension?: string;
  description?: string;
  durationSeconds?: number;
}

export interface SeriesDetail {
  seriesId: string;
  episodes: CatalogEpisode[];
}

export interface EpgProgramme {
  id?: string;
  title: string;
  description?: string;
  start?: string;
  end?: string;
  startTimestamp?: number;
  stopTimestamp?: number;
}

export interface ChannelEpg {
  streamId: string;
  programmes: EpgProgramme[];
}
