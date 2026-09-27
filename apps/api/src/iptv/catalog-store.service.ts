import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import {
  CatalogItem,
  CatalogItemKind,
  CatalogSnapshot,
} from './domain/catalog';
import { CredentialCryptoService } from './security/credential-crypto.service';

interface SnapshotRow {
  provider: CatalogSnapshot['provider'];
  fetched_at: Date;
  generation_id: string;
}

interface CategoryRow {
  category_id: string;
  name: string;
  kind: CatalogItemKind;
  item_count: number | null;
}

interface ItemRow {
  item_id: string;
  title: string;
  kind: CatalogItemKind;
  category_id: string | null;
  logo_url: string | null;
  description: string | null;
  release_year: string | null;
  stream_url_ciphertext: Buffer | null;
  stream_url_iv: Buffer | null;
  stream_url_auth_tag: Buffer | null;
  stream_url_key_version: number | null;
}

@Injectable()
export class CatalogStoreService {
  private static readonly INSERT_CHUNK = 500;

  constructor(
    private readonly database: DatabaseService,
    private readonly crypto: CredentialCryptoService,
  ) {}

  async replace(
    subscriptionId: string,
    snapshot: CatalogSnapshot,
  ): Promise<void> {
    const generationId = randomUUID();
    try {
      await this.insertCategories(
        this.database,
        subscriptionId,
        generationId,
        snapshot,
      );
      await this.insertItems(
        this.database,
        subscriptionId,
        generationId,
        snapshot.items,
      );
      await this.database.withTransaction(async (client) => {
        for (
          let start = 0;
          start < snapshot.items.length;
          start += CatalogStoreService.INSERT_CHUNK
        ) {
          const discoveries = snapshot.items
            .slice(start, start + CatalogStoreService.INSERT_CHUNK)
            .map((item) => ({ kind: item.kind, item_id: item.id }));
          await client.query(
            `insert into app_private.catalog_item_discovery
               (subscription_id, kind, item_id, first_discovered_at, last_seen_at)
             select $1, x.kind, x.item_id, now(), now()
             from jsonb_to_recordset($2::jsonb) as x(kind text, item_id text)
             on conflict (subscription_id, kind, item_id) do update
               set last_seen_at = excluded.last_seen_at`,
            [subscriptionId, JSON.stringify(discoveries)],
          );
        }
        await client.query(
          `insert into app_private.catalog_snapshots
             (subscription_id, generation_id, provider, fetched_at, item_count, category_count, updated_at)
           values ($1, $2, $3, $4, $5, $6, now())
           on conflict (subscription_id) do update set
             generation_id = excluded.generation_id, provider = excluded.provider, fetched_at = excluded.fetched_at,
             item_count = excluded.item_count, category_count = excluded.category_count,
             updated_at = now()`,
          [
            subscriptionId,
            generationId,
            snapshot.provider,
            snapshot.fetchedAt,
            snapshot.items.length,
            snapshot.categories.length,
          ],
        );
      });
    } catch (error) {
      await Promise.allSettled([
        this.database.query(
          'delete from app_private.catalog_items where subscription_id = $1 and generation_id = $2',
          [subscriptionId, generationId],
        ),
        this.database.query(
          'delete from app_private.catalog_categories where subscription_id = $1 and generation_id = $2',
          [subscriptionId, generationId],
        ),
      ]);
      throw error;
    }
    // Promotion above is atomic. Old generations are now unreachable and can
    // be removed best-effort without keeping the promotion transaction open.
    await Promise.allSettled([
      this.database.query(
        'delete from app_private.catalog_items where subscription_id = $1 and generation_id <> $2',
        [subscriptionId, generationId],
      ),
      this.database.query(
        'delete from app_private.catalog_categories where subscription_id = $1 and generation_id <> $2',
        [subscriptionId, generationId],
      ),
    ]);
  }

  async getIndex(subscriptionId: string): Promise<CatalogSnapshot | null> {
    const header = await this.database.query<SnapshotRow>(
      'select provider, fetched_at, generation_id from app_private.catalog_snapshots where subscription_id = $1',
      [subscriptionId],
    );
    if (!header.rows[0]) return null;
    const [categories, items] = await Promise.all([
      this.database.query<CategoryRow>(
        `select c.category_id, c.name, c.kind, c.item_count
         from app_private.catalog_categories c
         join app_private.catalog_snapshots s on s.subscription_id = c.subscription_id and s.generation_id = c.generation_id
        where c.subscription_id = $1 order by c.kind, c.ordinal`,
        [subscriptionId],
      ),
      this.database.query<ItemRow>(
        `select item_id, title, kind, category_id, logo_url, description, release_year,
              stream_url_ciphertext, stream_url_iv, stream_url_auth_tag, stream_url_key_version
         from (
           select i.*, row_number() over (partition by kind order by ordinal) as kind_row
             from app_private.catalog_items i
             join app_private.catalog_snapshots s on s.subscription_id = i.subscription_id and s.generation_id = i.generation_id
            where i.subscription_id = $1
         ) preview where kind_row <= 150 order by kind, kind_row`,
        [subscriptionId],
      ),
    ]);
    return {
      provider: header.rows[0].provider,
      fetchedAt: header.rows[0].fetched_at,
      categories: categories.rows.map((row) => ({
        id: row.category_id,
        name: row.name,
        kind: row.kind,
        itemCount: row.item_count ?? undefined,
      })),
      items: items.rows.map((row) => this.mapItem(subscriptionId, row)),
      offset: 0,
      limit: items.rows.length,
      total: items.rows.length,
      hasMore: categories.rows.some((row) => (row.item_count ?? 0) > 150),
      stale: true,
    };
  }

  async getPage(
    subscriptionId: string,
    kind: CatalogItemKind,
    categoryId: string,
    offset: number,
    limit: number,
  ): Promise<CatalogSnapshot | null> {
    const index = await this.getIndex(subscriptionId);
    if (!index) return null;
    const [items, count] = await Promise.all([
      this.database.query<ItemRow>(
        `select item_id, title, kind, category_id, logo_url, description, release_year,
                stream_url_ciphertext, stream_url_iv, stream_url_auth_tag, stream_url_key_version
           from app_private.catalog_items i
           join app_private.catalog_snapshots s on s.subscription_id = i.subscription_id and s.generation_id = i.generation_id
          where i.subscription_id = $1 and i.kind = $2 and i.category_id = $3
          order by ordinal limit $4 offset $5`,
        [subscriptionId, kind, categoryId, limit, offset],
      ),
      this.database.query<{ count: string }>(
        `select count(*)::text as count from app_private.catalog_items i
          join app_private.catalog_snapshots s on s.subscription_id = i.subscription_id and s.generation_id = i.generation_id
         where i.subscription_id = $1 and i.kind = $2 and i.category_id = $3`,
        [subscriptionId, kind, categoryId],
      ),
    ]);
    const total = Number(count.rows[0]?.count ?? 0);
    return {
      ...index,
      categories: index.categories.filter(
        (category) => category.kind === kind && category.id === categoryId,
      ),
      items: items.rows.map((row) => this.mapItem(subscriptionId, row)),
      offset,
      limit,
      total,
      hasMore: offset + limit < total,
    };
  }

  /** First artwork of every package in the current snapshot (one index seek
      per package), keyed by `kind:categoryId`. */
  async getCategoryCovers(
    subscriptionId: string,
  ): Promise<Map<string, string>> {
    const result = await this.database.query<{
      kind: string;
      category_id: string;
      logo_url: string;
    }>(
      `select c.kind, c.category_id, cover.logo_url
         from app_private.catalog_categories c
         join app_private.catalog_snapshots s
           on s.subscription_id = c.subscription_id and s.generation_id = c.generation_id
         cross join lateral (
           select i.logo_url from app_private.catalog_items i
            where i.subscription_id = c.subscription_id and i.generation_id = c.generation_id
              and i.kind = c.kind and i.category_id = c.category_id
              and i.logo_url is not null and i.logo_url <> ''
            order by i.ordinal limit 1
         ) cover
        where c.subscription_id = $1`,
      [subscriptionId],
    );
    return new Map(
      result.rows.map((row) => [
        row.kind + ':' + row.category_id,
        row.logo_url,
      ]),
    );
  }

  async getRankedItems(
    subscriptionId: string,
    rail: 'trending' | 'latest' | 'recommended' | 'popular_live',
    accountId: string,
    limit = 30,
  ): Promise<CatalogItem[]> {
    const ranking =
      rail === 'latest'
        ? `d.first_discovered_at desc, i.ordinal`
        : rail === 'trending' || rail === 'popular_live'
          ? `(
              ln(1 + count(*) filter (where e.started)) * 2
              + ln(1 + count(distinct e.user_id)) * 6
              + ln(1 + coalesce(sum(
                  e.watch_seconds * case
                    when e.occurred_at >= now() - interval '24 hours' then 4
                    when e.occurred_at >= now() - interval '7 days' then 2
                    else 0.5
                  end
                ), 0) / 60.0) * 2.5
              + count(*) filter (where e.completed) * 0.35
            ) desc,
            (i.logo_url is not null) desc,
            max(e.occurred_at) desc nulls last,
            case when i.release_year ~ '^[0-9]{4}$' then i.release_year::integer else 0 end desc,
            i.ordinal`
          : `coalesce(max(g.affinity), 0) desc,
             coalesce(sum(e.watch_seconds) filter (where e.user_id = $2), 0) asc,
             count(distinct e.user_id) desc,
             (i.logo_url is not null) desc,
             d.first_discovered_at desc`;
    const historyJoin =
      rail === 'latest'
        ? ''
        : `left join app_private.content_viewing_events e
             on e.subscription_id = i.subscription_id and e.kind = i.kind and e.item_id = i.item_id
            ${rail === 'trending' || rail === 'popular_live' ? "and e.occurred_at >= now() - interval '30 days'" : "and e.occurred_at >= now() - interval '180 days'"}`;
    const genreJoin =
      rail === 'recommended'
        ? `left join (
             select ci.category_id,
                    sum(ve.watch_seconds) + count(*) filter (where ve.completed) * 300
                      + count(*) filter (where ve.started) * 60 as affinity
               from app_private.content_viewing_events ve
               join app_private.catalog_items ci
                 on ci.subscription_id = ve.subscription_id and ci.kind = ve.kind and ci.item_id = ve.item_id
               join app_private.catalog_snapshots cs
                 on cs.subscription_id = ci.subscription_id and cs.generation_id = ci.generation_id
              where ve.subscription_id = $1 and ve.user_id = $2
                and ve.occurred_at >= now() - interval '180 days'
              group by ci.category_id
           ) g on g.category_id = i.category_id`
        : '';
    const result = await this.database.query<ItemRow>(
      `select i.item_id, i.title, i.kind, i.category_id, i.logo_url, i.description, i.release_year,
              i.stream_url_ciphertext, i.stream_url_iv, i.stream_url_auth_tag, i.stream_url_key_version
         from app_private.catalog_items i
         join app_private.catalog_snapshots s
           on s.subscription_id = i.subscription_id and s.generation_id = i.generation_id
         join app_private.catalog_item_discovery d
           on d.subscription_id = i.subscription_id and d.kind = i.kind and d.item_id = i.item_id
         ${historyJoin}
         ${genreJoin}
        where i.subscription_id = $1::uuid
          and $2::uuid is not null
          and i.kind ${rail === 'popular_live' ? "= 'live'" : "in ('vod', 'series')"}
          ${
            rail === 'recommended'
              ? `and exists (
            select 1 from app_private.content_viewing_events personal_history
             where personal_history.subscription_id = $1::uuid
               and personal_history.user_id = $2::uuid
               and personal_history.kind in ('vod', 'series')
               and personal_history.occurred_at >= now() - interval '180 days'
          )`
              : ''
          }
        group by i.subscription_id, i.generation_id, i.kind, i.item_id, i.title, i.category_id,
                 i.logo_url, i.description, i.release_year, i.stream_url_ciphertext, i.stream_url_iv,
                 i.stream_url_auth_tag, i.stream_url_key_version, i.ordinal, d.first_discovered_at
        order by ${ranking}
        limit $3::integer`,
      [subscriptionId, accountId, limit],
    );
    return result.rows.map((row) => this.mapItem(subscriptionId, row));
  }

  private async insertCategories(
    client: DatabaseService,
    subscriptionId: string,
    generationId: string,
    snapshot: CatalogSnapshot,
  ) {
    if (snapshot.categories.length === 0) return;
    await client.query(
      `insert into app_private.catalog_categories
         (subscription_id, generation_id, kind, category_id, name, item_count, ordinal)
       select $1, $2, x.kind, x.category_id, x.name, x.item_count, x.ordinal
       from jsonb_to_recordset($3::jsonb)
         as x(kind text, category_id text, name text, item_count integer, ordinal integer)`,
      [
        subscriptionId,
        generationId,
        JSON.stringify(
          snapshot.categories.map((category, ordinal) => ({
            kind: category.kind,
            category_id: category.id,
            name: category.name,
            item_count: category.itemCount ?? null,
            ordinal,
          })),
        ),
      ],
    );
  }

  private async insertItems(
    client: DatabaseService,
    subscriptionId: string,
    generationId: string,
    items: CatalogItem[],
  ) {
    for (
      let start = 0;
      start < items.length;
      start += CatalogStoreService.INSERT_CHUNK
    ) {
      const rows = items
        .slice(start, start + CatalogStoreService.INSERT_CHUNK)
        .map((item, index) => {
          const encrypted = item.streamUrl
            ? this.crypto.encrypt(
                item.streamUrl,
                this.streamPurpose(subscriptionId, item.kind, item.id),
              )
            : undefined;
          return {
            kind: item.kind,
            item_id: item.id,
            category_id: item.categoryId ?? null,
            title: item.title,
            logo_url: item.logoUrl ?? null,
            description: item.description ?? null,
            release_year: item.year ?? null,
            ciphertext: encrypted?.ciphertext.toString('base64') ?? null,
            iv: encrypted?.iv.toString('base64') ?? null,
            auth_tag: encrypted?.authTag.toString('base64') ?? null,
            key_version: encrypted?.keyVersion ?? null,
            ordinal: start + index,
          };
        });
      await client.query(
        `insert into app_private.catalog_items
           (subscription_id, generation_id, kind, item_id, category_id, title, logo_url, description, release_year,
            stream_url_ciphertext, stream_url_iv, stream_url_auth_tag, stream_url_key_version, ordinal)
         select $1, $2, x.kind, x.item_id, x.category_id, x.title, x.logo_url, x.description, x.release_year,
                decode(x.ciphertext, 'base64'), decode(x.iv, 'base64'), decode(x.auth_tag, 'base64'),
                x.key_version, x.ordinal
         from jsonb_to_recordset($3::jsonb) as x(
           kind text, item_id text, category_id text, title text, logo_url text, description text,
           release_year text, ciphertext text, iv text, auth_tag text, key_version smallint, ordinal integer)`,
        [subscriptionId, generationId, JSON.stringify(rows)],
      );
    }
  }

  private mapItem(subscriptionId: string, row: ItemRow): CatalogItem {
    const streamUrl =
      row.stream_url_ciphertext &&
      row.stream_url_iv &&
      row.stream_url_auth_tag &&
      row.stream_url_key_version
        ? this.crypto.decrypt(
            {
              ciphertext: row.stream_url_ciphertext,
              iv: row.stream_url_iv,
              authTag: row.stream_url_auth_tag,
              keyVersion: row.stream_url_key_version,
            },
            this.streamPurpose(subscriptionId, row.kind, row.item_id),
          )
        : undefined;
    return {
      id: row.item_id,
      title: row.title,
      kind: row.kind,
      categoryId: row.category_id ?? undefined,
      streamUrl,
      logoUrl: row.logo_url ?? undefined,
      description: row.description ?? undefined,
      year: row.release_year ?? undefined,
    };
  }

  private streamPurpose(
    subscriptionId: string,
    kind: CatalogItemKind,
    itemId: string,
  ) {
    return `catalog-stream:v1:${subscriptionId}:${kind}:${itemId}`;
  }
}
