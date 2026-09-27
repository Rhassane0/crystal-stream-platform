import { test } from "node:test";
import assert from "node:assert/strict";
import { artworkUrl } from "../src/artwork.ts";
import { itemKey } from "../src/domain.ts";
import { PersonalClient, publicItems } from "../src/services.ts";
import type { CatalogDiskCache } from "../src/cache.ts";
const provider = {
  type: "xtream" as const,
  host: "https://provider.example",
  username: "test",
  password: "private",
};

test("artwork resizing keeps signed URLs intact and gives Lite smaller TMDB sizes", () => {
  assert.equal(
    artworkUrl("https://image.tmdb.org/t/p/original/photo.jpg", true),
    "https://image.tmdb.org/t/p/w342/photo.jpg",
  );
  assert.equal(
    artworkUrl("https://image.tmdb.org/t/p/original/photo.jpg", false, true),
    "https://image.tmdb.org/t/p/w780/photo.jpg",
  );
  const signed = "https://other.example/image.jpg?signature=abc&width=900";
  assert.equal(artworkUrl(signed, true), signed);
  assert.equal(artworkUrl("javascript:alert(1)", true), undefined);
});
test("saved library removes every transport URL and distinguishes series from episodes", () => {
  const item = {
    kind: "series" as const,
    id: "1",
    title: "Episode",
    seriesId: "1",
    streamUrl: "https://private",
    browserStreamUrl: "https://private-hls",
    logoUrl: "https://private-image",
  };
  assert.notEqual(itemKey(item), itemKey({ kind: "series", id: "1" }));
  assert.deepEqual(
    Object.keys(publicItems([item])[0]).filter((key) =>
      key.toLowerCase().includes("url"),
    ),
    [],
  );
  assert.equal(publicItems([item])[0].seriesId, "1");
});
test("foreground channel paging works during playback and cache failure cannot block results", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify([{ stream_id: 3, name: "Channel" }]));
  const disk = {
    get: async () => undefined,
    put: async () => {
      throw new Error("Storage full");
    },
  } as unknown as CatalogDiskCache;
  try {
    const client = new PersonalClient(provider, disk, "test");
    client.setPlaybackActive(true);
    await assert.rejects(client.page("live", "1"), /paused/);
    assert.equal((await client.page("live", "1", 0, true)).items[0].id, "3");
  } finally {
    globalThis.fetch = original;
  }
});
test("successive searches reuse indexes; superseded search does not fetch subsequent kinds", async () => {
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return new Response(
      JSON.stringify([{ stream_id: 1, series_id: 1, name: "News" }]),
    );
  };
  try {
    const client = new PersonalClient(provider);
    assert.equal((await client.search("News")).length, 3);
    assert.equal((await client.search("New")).length, 3);
    assert.equal(requests, 3);
    const stale = new PersonalClient(provider);
    assert.equal((await stale.search("News", () => false)).length, 0);
    assert.equal(requests, 3);
  } finally {
    globalThis.fetch = original;
  }
});
test("saved favorite beyond the first page resolves without repeated category downloads", async () => {
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return new Response(
      JSON.stringify(
        Array.from({ length: 100 }, (_, n) => ({
          stream_id: n,
          name: "Movie",
          container_extension: "mp4",
        })),
      ),
    );
  };
  try {
    const item = await new PersonalClient(provider).resolve({
      id: "95",
      title: "Movie",
      kind: "vod",
      categoryId: "4",
    });
    assert.ok(item.streamUrl?.endsWith("/95.mp4"));
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = original;
  }
});
