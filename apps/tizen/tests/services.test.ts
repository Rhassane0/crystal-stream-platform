import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ManagedClient,
  PersonalClient,
  HttpError,
  request,
} from "../src/services.ts";
test("managed sign-in sends Tizen platform, bearer token and installation identity", async () => {
  const original = globalThis.fetch;
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(
      JSON.stringify(
        calls.length === 1
          ? {
              access_token: "customer-token",
              refresh_token: "customer-refresh",
              expires_in: 3600,
              user: { id: "test-user" },
            }
          : {
              accessToken: "player-token",
              refreshToken: "player-refresh",
              expiresAt: "2026-10-01T00:00:00Z",
            },
      ),
      { status: 200 },
    );
  };
  try {
    const client = new ManagedClient(
      "https://api.example",
      "https://auth.example",
      "sb_publishable_test",
      "test-installation",
    );
    const result = await client.signIn("test@example.com", "test-password");
    assert.equal(result.player.accessToken, "player-token");
    assert.equal(calls[1].url, "https://api.example/v1/mobile/session");
    assert.equal(JSON.parse(String(calls[1].init!.body)).platform, "tizen_tv");
    assert.equal(
      JSON.parse(String(calls[1].init!.body)).installationId,
      "test-installation",
    );
    assert.equal(
      (calls[1].init!.headers as Record<string, string>).Authorization,
      "Bearer customer-token",
    );
    assert.equal(calls[0].init!.credentials, "omit");
  } finally {
    globalThis.fetch = original;
  }
});
test("personal Xtream uses provider URLs and serialized category requests", async () => {
  const original = globalThis.fetch;
  const calls: URL[] = [];
  let active = 0,
    maxActive = 0;
  globalThis.fetch = async (value) => {
    const url = new URL(String(value));
    calls.push(url);
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active--;
    return new Response(
      JSON.stringify(
        url.searchParams.has("action")
          ? [{ category_id: "1", category_name: "Test" }]
          : { user_info: { auth: 1, status: "Active" } },
      ),
    );
  };
  try {
    const client = new PersonalClient({
      type: "xtream",
      host: "https://provider.example/sub/",
      username: "a+b",
      password: "p&q",
    });
    const catalog = await client.catalog();
    assert.equal(catalog.categories.length, 3);
    assert.equal(maxActive, 1);
    assert.ok(calls.every((url) => url.host === "provider.example"));
    assert.equal(calls[0].searchParams.get("password"), "p&q");
  } finally {
    globalThis.fetch = original;
  }
});
test("HTTP errors preserve only status and enforce payload limit", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response("private provider error body", { status: 403 });
    await assert.rejects(
      request("https://provider.example"),
      (error: HttpError) =>
        error.status === 403 && !error.message.includes("private"),
    );
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ huge: "x".repeat(100) }));
    await assert.rejects(
      request("https://provider.example", {}, 1000, 50),
      /too large/,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("Xtream category pages reuse the downloaded category rather than refetching", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response(
      JSON.stringify(
        Array.from({ length: 150 }, (_, index) => ({
          stream_id: index + 1,
          name: "Movie " + index,
          container_extension: "mp4",
        })),
      ),
    );
  };
  try {
    const client = new PersonalClient({
      type: "xtream",
      host: "https://provider.example",
      username: "test-user",
      password: "test-only",
    });
    const first = await client.page("vod", "1");
    const second = await client.page("vod", "1", 72);
    assert.equal(calls, 1);
    assert.equal(first.items.length, 72);
    assert.equal(second.items[0].id, "73");
    assert.equal(second.hasMore, true);
  } finally {
    globalThis.fetch = original;
  }
});
test("playback cancels catalog work and prevents background provider requests", async () => {
  const original = globalThis.fetch;
  let started = false;
  globalThis.fetch = async (_url, init) =>
    new Promise((_resolve, reject) => {
      started = true;
      init?.signal?.addEventListener("abort", () =>
        reject(new Error("cancelled")),
      );
    });
  try {
    const client = new PersonalClient({
      type: "xtream",
      host: "https://provider.example",
      username: "test",
      password: "test-only",
    });
    const pending = client.page("vod", "1");
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(started, true);
    client.setPlaybackActive(true);
    await assert.rejects(pending, /deferred|cancelled/);
    await assert.rejects(client.page("vod", "2"), /paused/);
    client.setPlaybackActive(false);
  } finally {
    globalThis.fetch = original;
  }
});
