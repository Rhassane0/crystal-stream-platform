import { readFile, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { PersonalClient, HttpError } from "../src/services.ts";

// Credentials are read locally and never included in the report or errors.
const env = await readFile(
  new URL("../../../.env.iptv-test", import.meta.url),
  "utf8",
);
const playlist = env.match(/^IPTV_TEST_URL=(.+)$/m)?.[1]?.trim();
if (!playlist) throw new Error("Missing private IPTV test configuration");
const originalFetch = globalThis.fetch;
const requests = [];
globalThis.fetch = async (url, init) => {
  const started = performance.now();
  const action = new URL(url).searchParams.get("action") || "authenticate";
  try {
    const response = await originalFetch(url, init);
    requests.push({
      action,
      status: response.status,
      headersMs: Math.round(performance.now() - started),
      cors: response.headers.get("access-control-allow-origin"),
    });
    return response;
  } catch {
    requests.push({
      action,
      status: "network-error",
      headersMs: Math.round(performance.now() - started),
    });
    throw new Error("Provider network request failed");
  }
};
const report = {
  testedAt: new Date().toISOString(),
  environment: "Windows PC / Node; actual PersonalClient transport",
  measurements: [],
  requests,
};
const client = new PersonalClient({ type: "m3u", url: playlist });
try {
  const start = performance.now();
  const catalog = await client.catalog();
  report.measurements.push({
    operation: "authenticate-and-categories",
    ms: Math.round(performance.now() - start),
    categories: Object.fromEntries(
      ["live", "vod", "series"].map((kind) => [
        kind,
        catalog.categories.filter((c) => c.kind === kind).length,
      ]),
    ),
  });
  for (const kind of ["live", "vod", "series"]) {
    const category = catalog.categories.find((c) => c.kind === kind);
    if (!category) continue;
    for (const temperature of ["cold", "warm"]) {
      const before = requests.length;
      const started = performance.now();
      const page = await client.page(kind, category.id);
      report.measurements.push({
        operation: `${kind}-first-category-${temperature}`,
        ms: Math.round(performance.now() - started),
        categoryItems: page.total,
        renderedPageItems: page.items.length,
        networkRequests: requests.length - before,
      });
    }
  }
  // One bounded stream probe, sequentially: this subscription permits one connection.
  const live = catalog.categories.find((c) => c.kind === "live");
  if (live) {
    const page = await client.page("live", live.id);
    const item = page.items.find((item) => item.streamUrl);
    if (item) {
      const started = performance.now();
      const controller = new AbortController();
      const deadline = setTimeout(() => controller.abort(), 15000);
      let reader;
      try {
        const response = await originalFetch(item.streamUrl, {
          signal: controller.signal,
        });
        reader = response.body?.getReader();
        const chunk = response.ok ? await reader?.read() : undefined;
        report.measurements.push({
          operation: "single-live-stream-first-bytes",
          ms: Math.round(performance.now() - started),
          status: response.status,
          bytesReceived: chunk?.value?.byteLength || 0,
          contentType: response.headers.get("content-type"),
        });
      } catch {
        report.measurements.push({
          operation: "single-live-stream-first-bytes",
          result: "network-failure-or-15s-timeout",
        });
      } finally {
        await reader?.cancel().catch(() => {});
        controller.abort();
        clearTimeout(deadline);
      }
    }
  }
  report.result = "catalog-tests-passed";
} catch (error) {
  report.result = "provider-test-failed";
  report.failure =
    error instanceof HttpError
      ? `HTTP ${error.status}`
      : "Network, timeout, or invalid provider response";
}
await writeFile(
  new URL("../../../docs/tizen-live-performance.json", import.meta.url),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
