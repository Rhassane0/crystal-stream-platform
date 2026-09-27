// Packages apps/tizen/dist as a Tizen web widget (.wgt).
//
//   pnpm --filter @iptv/tizen package
//
// The result is UNSIGNED: Samsung TVs only install a .wgt signed with a
// Samsung author + distributor certificate (Tizen Studio Certificate Manager,
// Samsung account, and the target TV's DUID). Sign it with:
//   tizen package -t wgt -s <profile> -- release/<file>.wgt
// A .wgt is a zip with config.xml at its root. PowerShell's Compress-Archive
// writes backslash paths, which Tizen rejects, so a minimal zip writer is used.
import "./build.mjs";
import { readdir, readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { resolve, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const config = await readFile(resolve(dist, "config.xml"), "utf8");
const version = /<widget[^>]*\bversion="([^"]+)"/.exec(config)?.[1] || "0.0.0";

async function files(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await files(path)));
    // Tizen signing adds its own signature files; never ship stale ones.
    else if (!/^(author-signature|signature\d+)\.xml$/.test(entry.name))
      out.push(path);
  }
  return out;
}

const table = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(data) {
  let c = 0xffffffff;
  for (const byte of data) c = table[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function dosTime(date) {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    date: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

const locals = [];
const centrals = [];
let offset = 0;
// config.xml first, then everything else in a stable order.
const list = (await files(dist)).sort((a, b) =>
  a.endsWith(sep + "config.xml") ? -1 : b.endsWith(sep + "config.xml") ? 1 : a.localeCompare(b),
);
for (const path of list) {
  const name = Buffer.from(relative(dist, path).split(sep).join("/"), "utf8");
  const data = await readFile(path);
  const packed = deflateRawSync(data, { level: 9 });
  const store = packed.length >= data.length;
  const body = store ? data : packed;
  const crc = crc32(data);
  const { time, date } = dosTime((await stat(path)).mtime);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6); // UTF-8 names
  local.writeUInt16LE(store ? 0 : 8, 8);
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(date, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(store ? 0 : 8, 10);
  central.writeUInt16LE(time, 12);
  central.writeUInt16LE(date, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(body.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(offset, 42);
  locals.push(local, name, body);
  centrals.push(central, name);
  offset += local.length + name.length + body.length;
}
const directory = Buffer.concat(centrals);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(list.length, 8);
end.writeUInt16LE(list.length, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(offset, 16);

await mkdir(resolve(root, "release"), { recursive: true });
const output = resolve(root, "release", `NovaTV-${version}-unsigned.wgt`);
await writeFile(output, Buffer.concat([...locals, directory, end]));
console.log(`${list.length} files -> ${output} (${Math.round((offset + directory.length + 22) / 1024)} KB, unsigned)`);
