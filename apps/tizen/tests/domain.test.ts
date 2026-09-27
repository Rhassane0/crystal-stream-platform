import { test } from "node:test";
import assert from "node:assert/strict";
import {
  M3uParser,
  mergeItems,
  optimizeProvider,
  packageName,
  performanceProfile,
  httpUrl,
} from "../src/domain.ts";
import { SecureStore } from "../src/platform.ts";
test("incremental M3U supports Unicode, relative URLs and chunk boundaries", () => {
  const parser = new M3uParser("https://provider.example/list/index.m3u");
  parser.push(
    '#EXTM3U\n#EXTINF:-1 group-title="أفلام" tvg-logo="https://art.example/x.png",عنوان\n../mov',
  );
  parser.push(
    'ie.mp4\n#EXTINF:-1 group-title="News",Live\nhttps://provider.example/live.ts',
    true,
  );
  assert.equal(parser.items.length, 2);
  assert.equal(parser.items[0].title, "عنوان");
  assert.equal(parser.items[0].kind, "vod");
  assert.equal(parser.items[0].streamUrl, "https://provider.example/movie.mp4");
  assert.equal(parser.items[1].kind, "live");
  assert.equal(parser.categories.size, 2);
});
test("unsafe URLs are rejected and playlist bounds are enforced", () => {
  assert.throws(() => httpUrl("javascript:alert(1)"));
  assert.throws(() => httpUrl("https://name:secret@host.example"));
  const parser = new M3uParser("https://host.example/list.m3u", 1);
  assert.throws(
    () => parser.push("#EXTINF:-1,A\na.ts\n#EXTINF:-1,B\nb.ts", true),
    /limit/,
  );
});
test("playlist titles and quoted attributes retain commas", () => {
  const parser = new M3uParser("https://provider.example/index.m3u");
  parser.push(
    '#EXTINF:-1 group-title="News, World",Morning, Live\nlive.ts',
    true,
  );
  assert.equal(parser.items[0].title, "Morning, Live");
  assert.equal(Array.from(parser.categories.values())[0].name, "News, World");
});
test("credential-bearing get.php normalizes to a direct Xtream provider", () => {
  assert.deepEqual(
    optimizeProvider({
      type: "m3u",
      url: "https://host.example/sub/get.php?username=a%2Bb&password=p%26q",
    }),
    {
      type: "xtream",
      host: "https://host.example/sub/",
      username: "a+b",
      password: "p&q",
    },
  );
});
test("paging does not collide between live and VOD ids", () => {
  const items = mergeItems(
    [{ id: "1", kind: "live", title: "Channel" }],
    [
      { id: "1", kind: "vod", title: "Movie" },
      { id: "1", kind: "live", title: "Updated" },
    ],
  );
  assert.equal(items.length, 2);
  assert.equal(items[0].title, "Updated");
  assert.equal(packageName("12 - Cinema | Arabic"), "Cinema Arabic");
});
test("older TVs get rendering reductions and a user override", () => {
  assert.equal(performanceProfile("5.5", "auto").lite, true);
  assert.equal(performanceProfile("6.0", "auto").lite, false);
  assert.equal(performanceProfile("4.0", "full").lite, false);
  assert.equal(performanceProfile("10.0", "lite").rotateHero, false);
});
test("missing secure storage is memory-only and cleared on logout", async () => {
  const store = new SecureStore();
  await store.set("session", { token: "test-only" });
  assert.equal(store.persistent, false);
  assert.deepEqual(store.get("session"), { token: "test-only" });
  assert.equal(new SecureStore().get("session"), undefined);
  store.remove("session");
  assert.equal(store.get("session"), undefined);
});
