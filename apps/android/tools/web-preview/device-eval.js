// Evaluate JS inside the running app's WebView on a connected device/emulator
// (debug builds expose DevTools over adb).
//
//   adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>
//   node device-eval.js "<js-expression>" [port]
//
// Prints the JSON result; also prints any exceptions thrown while evaluating.
const http = require('http');
const [expr, port = '9333'] = process.argv.slice(2);
if (!expr) { console.error('usage: node device-eval.js "<js>" [port]'); process.exit(1); }

http.get({ host: '127.0.0.1', port, path: '/json' }, (res) => {
  let d = ''; res.on('data', (c) => d += c);
  res.on('end', async () => {
    const page = JSON.parse(d).find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pending = new Map(); const errors = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    });
    const send = (method, params = {}) => new Promise((resolve) => { const i = ++id; pending.set(i, resolve); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Runtime.enable');
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    const out = r.result && r.result.result ? r.result.result.value : r.result;
    console.log(JSON.stringify(out, null, 2));
    if (r.result && r.result.exceptionDetails) console.error('EXCEPTION:', r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
    if (errors.length) console.error('PAGE ERRORS:\n' + errors.join('\n'));
    ws.close();
  });
}).on('error', (e) => { console.error(e.message); process.exit(1); });
