/* Load-generation worker. One of these runs per CPU core.
 * Closed-loop: each virtual user fires a request, waits for the response,
 * then immediately fires the next. Latency samples go back to the parent. */
import { parentPort, workerData } from 'node:worker_threads';
import http from 'node:http';
import https from 'node:https';

const { target, path, vus, durationMs, keepAlive, timeoutMs, headers } = workerData;

const url = new URL(path, target);
const isHttps = url.protocol === 'https:';
const transport = isHttps ? https : http;
const agent = new transport.Agent({
  keepAlive,
  maxSockets: keepAlive ? vus : Infinity,
  // A fresh connection per request models distinct users far better than
  // one reused socket does — TLS handshakes are a real part of the cost.
  keepAliveMsecs: keepAlive ? 30_000 : 0,
});

const samples = [];
const statuses = new Map();
const errors = new Map();
let sent = 0;

const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

function classify(err) {
  const code = err?.code || err?.message || 'unknown';
  if (code.includes('ETIMEDOUT') || code === 'timeout') return 'timeout';
  if (code.includes('ECONNRESET')) return 'conn_reset';
  if (code.includes('ECONNREFUSED')) return 'conn_refused';
  if (code.includes('EAI_AGAIN') || code.includes('ENOTFOUND')) return 'dns';
  if (code.includes('socket hang up')) return 'socket_hangup';
  if (code.includes('EMFILE') || code.includes('ENFILE')) return 'local_fd_limit';
  return String(code).slice(0, 40);
}

function once() {
  return new Promise((resolve) => {
    const started = process.hrtime.bigint();
    let settled = false;
    const done = (fn) => {
      if (settled) return;
      settled = true;
      fn();
      resolve();
    };

    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: url.pathname + url.search,
        method: 'GET',
        agent,
        headers: { 'user-agent': 'nova-loadtest/1', accept: '*/*', ...headers },
      },
      (res) => {
        // Drain the body: an unread response keeps the socket busy and
        // silently skews every number that follows.
        res.on('data', () => {});
        res.on('end', () =>
          done(() => {
            const ms = Number(process.hrtime.bigint() - started) / 1e6;
            samples.push(ms);
            bump(statuses, res.statusCode);
          }),
        );
        res.on('error', (err) => done(() => bump(errors, classify(err))));
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }));
    });
    req.on('error', (err) => done(() => bump(errors, classify(err))));
    req.end();
    sent += 1;
  });
}

async function virtualUser(deadline) {
  while (Date.now() < deadline) await once();
}

const deadline = Date.now() + durationMs;
await Promise.all(Array.from({ length: vus }, () => virtualUser(deadline)));

parentPort.postMessage({
  samples,
  sent,
  statuses: [...statuses],
  errors: [...errors],
});
