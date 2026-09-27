import { test } from "node:test";
import assert from "node:assert/strict";
import { CatalogDiskCache } from "../src/cache.ts";
import type { CacheRecord, RecordStore } from "../src/cache.ts";
import { SecureStore } from "../src/platform.ts";
function setup(maxRecords = 3) {
  const secrets = new Map<string, string>();
  const rows = new Map<string, CacheRecord>();
  const secure = new SecureStore(
    {
      saveData: (name, value, _password, success) => {
        secrets.set(name, value);
        success();
      },
      getData: (alias) => secrets.get(alias.name)!,
      removeData: (alias) => {
        secrets.delete(alias.name);
      },
    },
    "test.package",
  );
  const store: RecordStore = {
    get: async (id) => rows.get(id),
    put: async (row) => {
      rows.set(row.id, row);
    },
    all: async () => Array.from(rows.values()),
    remove: async (id) => {
      rows.delete(id);
    },
  };
  return {
    cache: new CatalogDiskCache(secure, store, maxRecords, 4096),
    rows,
    secrets,
  };
}
test("persistent catalog cache encrypts credential-bearing data and scopes records", async () => {
  const { cache, rows } = setup();
  await cache.put("provider-fingerprint", "home", {
    streamUrl: "https://example.test/live/test-user/test-password/1.ts",
  });
  assert.equal(
    JSON.stringify(Array.from(rows.values())).includes("test-password"),
    false,
  );
  assert.deepEqual(await cache.get("provider-fingerprint", "home"), {
    streamUrl: "https://example.test/live/test-user/test-password/1.ts",
  });
  assert.equal(await cache.get("another-provider", "home"), undefined);
});
test("cache enforces record limits and rejects tampered payloads", async () => {
  const { cache, rows } = setup(2);
  for (let i = 0; i < 3; i++) {
    await cache.put("account", String(i), { title: "Item " + i });
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  assert.equal(rows.size, 2);
  assert.equal(await cache.get("account", "0"), undefined);
  const row = rows.get("account:2")!;
  new Uint8Array(row.ciphertext)[0] ^= 255;
  assert.equal(await cache.get("account", "2"), undefined);
  assert.equal(rows.has("account:2"), false);
  await cache.clear("account");
  assert.equal(rows.size, 0);
});
