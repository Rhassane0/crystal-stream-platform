import { build } from "esbuild";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const values = {};
try {
  for (const line of (
    await readFile(resolve(root, ".env.local"), "utf8")
  ).split(/\r?\n/)) {
    const match = line.match(
      /^(CRYSTAL_API_URL|CRYSTAL_SUPABASE_URL|CRYSTAL_SUPABASE_PUBLISHABLE_KEY)=(.*)$/,
    );
    if (match) values[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, "");
  }
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
for (const key of [
  "CRYSTAL_API_URL",
  "CRYSTAL_SUPABASE_URL",
  "CRYSTAL_SUPABASE_PUBLISHABLE_KEY",
]) {
  if (process.env[key]) values[key] = process.env[key];
}
for (const key of ["CRYSTAL_API_URL", "CRYSTAL_SUPABASE_URL"]) {
  if (values[key] && new URL(values[key]).protocol !== "https:")
    throw new Error(`${key} must use HTTPS`);
}
if (
  values.CRYSTAL_SUPABASE_PUBLISHABLE_KEY &&
  !values.CRYSTAL_SUPABASE_PUBLISHABLE_KEY.startsWith("sb_publishable_")
) {
  throw new Error("Only a Supabase publishable key can enter the TV bundle");
}
await mkdir(resolve(root, "dist"), { recursive: true });
await cp(resolve(root, "public"), resolve(root, "dist"), { recursive: true });
await cp(resolve(root, "config.xml"), resolve(root, "dist/config.xml"));
const require = createRequire(import.meta.url);
await cp(
  require.resolve("hls.js/dist/hls.min.js"),
  resolve(root, "dist/hls.min.js"),
);
await cp(
  resolve(dirname(require.resolve("hls.js/package.json")), "LICENSE"),
  resolve(root, "dist/HLS-LICENSE.txt"),
);
await build({
  entryPoints: [resolve(root, "src/main.ts")],
  outfile: resolve(root, "dist/app.js"),
  bundle: true,
  format: "iife",
  target: "chrome56",
  minify: true,
  sourcemap: false,
  define: { __NOVA_CONFIG__: JSON.stringify(values) },
});
await build({
  entryPoints: [resolve(root, "src/catalog-worker.ts")],
  outfile: resolve(root, "dist/catalog-worker.js"),
  bundle: true,
  format: "iife",
  target: "chrome56",
  minify: true,
});
await writeFile(
  resolve(root, "dist/build-info.json"),
  JSON.stringify(
    { version: "0.1.0", target: "chrome56", builtAt: new Date().toISOString() },
    null,
    2,
  ),
);
console.log(
  "Tizen web bundle built (unsigned; hardware compatibility unverified).",
);
