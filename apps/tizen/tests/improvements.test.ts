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
test("package covers stream only the start of a movie list and stop at the first poster", async () => {
  const original = globalThis.fetch;
  const encoder = new TextEncoder();
  let pulled = 0,
    cancelled = false;
  const chunks = [
    '[{"stream_id":1,"name":"No art","stream_icon":""},',
    '{"stream_id":2,"name":"First","stream_icon":"https:\/\/image.tmdb.org\/t\/p\/w500\/a.jpg"},',
    '{"stream_id":3,"name":"Later","stream_icon":"https://img.example/b.jpg"}',
    ...Array.from({ length: 50 }, () => ',{"stream_id":9,"name":"x","stream_icon":"https://img.example/c.jpg"}'),
    "]",
  ];
  const requested: string[] = [];
  globalThis.fetch = async (input) => {
    requested.push(String(input));
    return new Response(
      new ReadableStream({
        pull(controller) {
          if (pulled < chunks.length) controller.enqueue(encoder.encode(chunks[pulled++]));
          else controller.close();
        },
        cancel() {
          cancelled = true;
        },
      }),
    );
  };
  try {
    const client = new PersonalClient(provider);
    assert.equal(
      await client.categoryCover("vod", "7"),
      "https://image.tmdb.org/t/p/w500/a.jpg",
    );
    assert.ok(cancelled, "the rest of the list is not downloaded");
    assert.ok(pulled < chunks.length / 2);
    assert.match(requested[0], /action=get_vod_streams/);
    assert.match(requested[0], /category_id=7/);
    globalThis.fetch = async () => new Response("[]");
    assert.equal(await client.categoryCover("series", "3"), "", "an empty package has no artwork");
    globalThis.fetch = async () => new Response("oops", { status: 500 });
    assert.equal(await client.categoryCover("vod", "1"), undefined, "undecided: use the regular path");
    globalThis.fetch = async () =>
      new Response('[{"series_id":5,"name":"S","cover":"https://img.example/s.jpg"}]');
    assert.equal(await client.categoryCover("series", "4"), "https://img.example/s.jpg");
    client.setPlaybackActive(true);
    assert.equal(await client.categoryCover("vod", "2"), undefined, "never runs during playback");
  } finally {
    globalThis.fetch = original;
  }
});
test("Home warm-ups read only the first titles of a package and stop the transfer", async () => {
  const original = globalThis.fetch;
  const encoder = new TextEncoder();
  let pulled = 0,
    cancelled = false;
  const chunks = [
    '[{"stream_id":1,"name":"A \\"quoted\\" {brace}","stream_icon":"https://img.example/1.jpg","container_extension":"mkv"},',
    '{"stream_id":2,"name":"B","stream_icon":"https:\/\/img.example\/2.jpg"},{"stream_id":3,"na',
    'me":"C","stream_icon":""}',
    ...Array.from({ length: 50 }, () => ',{"stream_id":9,"name":"x","stream_icon":""}'),
    "]",
  ];
  globalThis.fetch = async () =>
    new Response(
      new ReadableStream({
        pull(controller) {
          if (pulled < chunks.length) controller.enqueue(encoder.encode(chunks[pulled++]));
          else controller.close();
        },
        cancel() {
          cancelled = true;
        },
      }),
    );
  try {
    const client = new PersonalClient(provider);
    const items = await client.categoryHead("vod", "7", 3);
    assert.deepEqual(
      items.map((x) => x.title),
      ['A "quoted" {brace}', "B", "C"],
    );
    assert.equal(items[0].categoryId, "7");
    assert.ok(items[0].streamUrl?.endsWith("/1.mkv"));
    assert.equal(items[1].logoUrl, "https://img.example/2.jpg");
    assert.ok(cancelled, "the rest of the list is not downloaded");
    globalThis.fetch = async () => new Response('[{"series_id":5,"name":"S","cover":"https://img.example/s.jpg"}]');
    const short = await client.categoryHead("series", "4", 12);
    assert.deepEqual(short.map((x) => x.id), ["5"], "a short package is read whole");
  } finally {
    globalThis.fetch = original;
  }
});
test("a pasted https:// playlist can be retried over http without touching the credentials", async () => {
  const { cleartextProvider } = await import("../src/domain.ts");
  assert.deepEqual(
    cleartextProvider({ type: "m3u", url: " HTTPS://line.example/get.php?username=a&password=b%26c&type=m3u_plus " }),
    { type: "m3u", url: "http://line.example/get.php?username=a&password=b%26c&type=m3u_plus" },
  );
  assert.deepEqual(
    cleartextProvider({ type: "xtream", host: "https://line.example:8080", username: "u", password: "p" }),
    { type: "xtream", host: "http://line.example:8080", username: "u", password: "p" },
  );
  assert.equal(cleartextProvider({ type: "m3u", url: "http://line.example/list.m3u" }), undefined);
});
