// Minimal DevTools-protocol driver for headless Edge/Chrome — no dependencies
// (uses Node's global WebSocket). Lets us screenshot a phone-sized viewport and
// run JS in the page without the browser extension.
//
//   node cdp.js <url> <out.png> [js-expression] [width] [height]
//
// Prints the JSON result of the expression (if given) and writes the PNG.
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');

const [url, out, expr, w = '412', h = '915'] = process.argv.slice(2);
if (!url || !out) { console.error('usage: node cdp.js <url> <out.png> [js] [w] [h]'); process.exit(1); }

const candidates = [
  process.env.CHROME_BIN,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].filter((p) => p && fs.existsSync(p));
if (!candidates.length) { console.error('no Chrome/Edge found'); process.exit(1); }

const port = 9300 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'nova-cdp-'));
const browser = spawn(candidates[0], [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${w},${h}`, 'about:blank',
], { stdio: 'ignore' });

const getJson = (path) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path }, (res) => { let d = ''; res.on('data', (c) => d += c); res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } }); }).on('error', reject);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let targets = null;
  for (let i = 0; i < 50 && !targets; i++) { try { targets = await getJson('/json'); } catch (e) { await sleep(200); } }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  const errors = [];
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errors.push((d.exception && d.exception.description) || d.text); } if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error: ' + m.params.args.map((a) => a.value || a.description).join(' ')); });
  const send = (method, params = {}) => new Promise((resolve) => { const i = ++id; pending.set(i, resolve); ws.send(JSON.stringify({ id: i, method, params })); });

  await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url });
  await sleep(3500);
  if (expr) {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    console.log(JSON.stringify(r.result && r.result.result ? r.result.result.value : r, null, 2));
    await sleep(500);
  }
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  ws.close();
  browser.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  if (errors.length) console.error('PAGE ERRORS:\n' + errors.join('\n'));
  console.error('saved', out);
})().catch((e) => { console.error(e); browser.kill(); process.exit(1); });
