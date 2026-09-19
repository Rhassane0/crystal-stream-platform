#!/usr/bin/env node
/* +Nova load test — PHASE 1, READ-ONLY.
 *
 * Measures how the API and web app behave under sustained concurrency.
 * Every endpoint here is a GET that writes nothing: no accounts, no orders,
 * no credential reservations, no emails. Safe to run repeatedly.
 *
 * Usage:
 *   node scripts/loadtest/run.mjs --api https://<api-host> [options]
 *
 * Options:
 *   --api <url>        API base URL (required)
 *   --web <url>        Web app base URL (optional, adds a render scenario)
 *   --stages a,b,c     Concurrency steps (default 10,50,100,200)
 *   --duration <sec>   Seconds per stage (default 20)
 *   --timeout <ms>     Per-request timeout (default 10000)
 *   --fresh-conns      New TCP/TLS connection per request (models distinct users)
 *   --scenario <name>  Run one scenario only
 *   --json <path>      Write raw results as JSON
 */
import { Worker } from 'node:worker_threads';
import { cpus } from 'node:os';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/* Only these paths may be requested. Phase 1 is read-only by construction:
 * anything that writes must be added deliberately, not by passing a flag. */
const SCENARIOS = [
  {
    name: 'health-live',
    app: 'api',
    path: '/v1/health/live',
    what: 'Raw function capacity. No database, no Redis. Isolates Vercel/Lambda concurrency and cold starts.',
  },
  {
    name: 'health-ready',
    app: 'api',
    path: '/v1/health/ready',
    what: 'Takes a pool connection and runs "select 1", then checks the session store. The best read-only proxy for connection-pool behaviour under load.',
  },
  {
    name: 'web-home',
    app: 'web',
    path: '/',
    what: 'Next.js render + asset serving under load.',
  },
];

function parseArgs(argv) {
  const out = {
    stages: [10, 50, 100, 200],
    duration: 20,
    timeout: 10_000,
    freshConns: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--api') out.api = next();
    else if (a === '--web') out.web = next();
    else if (a === '--duration') out.duration = Number(next());
    else if (a === '--timeout') out.timeout = Number(next());
    else if (a === '--scenario') out.scenario = next();
    else if (a === '--json') out.json = next();
    else if (a === '--fresh-conns') out.freshConns = true;
    else if (a === '--stages') out.stages = next().split(',').map(Number).filter(Boolean);
    else if (a === '--help' || a === '-h') out.help = true;
    else {
      console.error(`Unknown option: ${a}`);
      process.exit(1);
    }
  }
  return out;
}

const pct = (sorted, p) => {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
};
const round = (n) => (n == null ? null : Math.round(n * 10) / 10);

async function runStage({ target, path: p, vus, durationMs, keepAlive, timeoutMs }) {
  const workerCount = Math.max(1, Math.min(cpus().length, vus));
  const base = Math.floor(vus / workerCount);
  const extra = vus % workerCount;

  const results = await Promise.all(
    Array.from({ length: workerCount }, (_, i) => {
      const share = base + (i < extra ? 1 : 0);
      return new Promise((resolve, reject) => {
        const w = new Worker(path.join(HERE, 'worker.mjs'), {
          workerData: { target, path: p, vus: share, durationMs, keepAlive, timeoutMs, headers: {} },
        });
        w.once('message', resolve);
        w.once('error', reject);
      });
    }),
  );

  const samples = results.flatMap((r) => r.samples).sort((a, b) => a - b);
  const sent = results.reduce((n, r) => n + r.sent, 0);
  const statuses = new Map();
  const errors = new Map();
  for (const r of results) {
    for (const [k, v] of r.statuses) statuses.set(k, (statuses.get(k) ?? 0) + v);
    for (const [k, v] of r.errors) errors.set(k, (errors.get(k) ?? 0) + v);
  }

  const ok = [...statuses].filter(([s]) => s >= 200 && s < 400).reduce((n, [, v]) => n + v, 0);
  const failed = sent - ok;
  const seconds = durationMs / 1000;

  return {
    vus,
    sent,
    ok,
    failed,
    errorRate: sent ? failed / sent : 0,
    rps: round(sent / seconds),
    p50: round(pct(samples, 50)),
    p95: round(pct(samples, 95)),
    p99: round(pct(samples, 99)),
    max: round(samples.at(-1)),
    statuses: Object.fromEntries([...statuses].sort((a, b) => a[0] - b[0])),
    errors: Object.fromEntries([...errors].sort((a, b) => b[1] - a[1])),
  };
}

function printStage(r) {
  const rate = (r.errorRate * 100).toFixed(1);
  const flag = r.errorRate > 0.01 ? '  <-- errors' : '';
  console.log(
    `  ${String(r.vus).padStart(5)} vus │ ${String(r.rps).padStart(8)} rps │ ` +
      `p50 ${String(r.p50).padStart(7)}ms │ p95 ${String(r.p95).padStart(7)}ms │ ` +
      `p99 ${String(r.p99).padStart(7)}ms │ err ${rate.padStart(5)}%${flag}`,
  );
  const notable = Object.entries(r.statuses).filter(([s]) => Number(s) >= 400);
  if (notable.length) console.log(`        status: ${notable.map(([s, n]) => `${s}×${n}`).join(' ')}`);
  if (Object.keys(r.errors).length) {
    console.log(`        errors: ${Object.entries(r.errors).map(([e, n]) => `${e}×${n}`).join(' ')}`);
  }
}

const args = parseArgs(process.argv);

if (args.help || !args.api) {
  console.log(`
+Nova load test — phase 1, read-only

  node scripts/loadtest/run.mjs --api https://<api-host> [--web https://<web-host>]

  --stages 10,50,100,200   concurrency steps
  --duration 20            seconds per stage
  --fresh-conns            new connection per request (models distinct users)
  --scenario health-ready  run one scenario only
  --json out.json          save raw results

Every request is a GET that writes nothing. No accounts, orders, credential
reservations or emails are created.
`);
  process.exit(args.api ? 0 : 1);
}

const chosen = SCENARIOS.filter(
  (s) => (!args.scenario || s.name === args.scenario) && (s.app === 'api' ? args.api : args.web),
);

if (!chosen.length) {
  console.error('No scenarios to run. Check --scenario, and pass --web for web scenarios.');
  process.exit(1);
}

console.log('\n+Nova load test — phase 1 (read-only)');
console.log(`  cores: ${cpus().length}   stages: ${args.stages.join(', ')}   ${args.duration}s each`);
console.log(`  connections: ${args.freshConns ? 'fresh per request' : 'keep-alive (reused)'}`);
if (!args.freshConns) {
  console.log('  note: keep-alive understates cost for distinct users — rerun with --fresh-conns');
}

const report = { startedAt: new Date().toISOString(), options: args, scenarios: [] };

for (const scenario of chosen) {
  const target = scenario.app === 'api' ? args.api : args.web;
  console.log(`\n── ${scenario.name}  ${target}${scenario.path}`);
  console.log(`   ${scenario.what}`);
  const stages = [];
  for (const vus of args.stages) {
    const r = await runStage({
      target,
      path: scenario.path,
      vus,
      durationMs: args.duration * 1000,
      keepAlive: !args.freshConns,
      timeoutMs: args.timeout,
    });
    printStage(r);
    stages.push(r);

    // Abort on edge-level blocking. A 403/429 wall means a firewall or rate
    // limiter has started shedding us, not that the app hit its ceiling —
    // continuing past it teaches nothing and deepens the block.
    const blocked = (r.statuses[403] ?? 0) + (r.statuses[429] ?? 0);
    if (r.sent && blocked / r.sent > 0.2) {
      console.log(
        `\n  ABORTED: ${blocked} of ${r.sent} responses were 403/429 — an edge firewall or\n` +
          '  rate limiter is blocking this client. This is not an application ceiling.\n' +
          '  Wait for the block to clear (usually tens of minutes), then resume at a lower\n' +
          '  stage, or allowlist your test source. Remaining stages skipped.',
      );
      report.abortedAt = { scenario: scenario.name, vus, blocked, sent: r.sent };
      break;
    }

    // Let connections drain and any autoscaler settle before the next step.
    await new Promise((r2) => setTimeout(r2, 3000));
  }
  report.scenarios.push({ ...scenario, target, stages });
}

console.log('\n── summary');
for (const s of report.scenarios) {
  const clean = [...s.stages].reverse().find((x) => x.errorRate <= 0.01);
  const degraded = s.stages.find((x) => x.errorRate > 0.01);
  console.log(`\n  ${s.name}`);
  console.log(`    highest clean stage : ${clean ? `${clean.vus} vus @ ${clean.rps} rps (p95 ${clean.p95}ms)` : 'none — errors at every level'}`);
  if (degraded) {
    const top = Object.entries(degraded.errors).sort((a, b) => b[1] - a[1])[0];
    console.log(`    first degraded at   : ${degraded.vus} vus (${(degraded.errorRate * 100).toFixed(1)}% errors${top ? `, mostly ${top[0]}` : ''})`);
  } else {
    console.log('    first degraded at   : not reached — raise --stages to find the ceiling');
  }
}

console.log(`
  Reading these numbers:
  - Errors climbing while rps stays flat = a ceiling was hit (pool, sockets, or function concurrency).
  - p99 rising sharply while p50 stays flat = queueing behind a contended resource.
  - conn_reset / socket_hangup at higher stages = the server or a proxy is shedding load.
  - local_fd_limit means THIS machine ran out of sockets, not the server. Lower the stage or test from a bigger box.
  - One machine cannot truly simulate 10k users. Find the per-stage ceiling here, then extrapolate or run distributed.
`);

if (args.json) {
  writeFileSync(args.json, JSON.stringify(report, null, 2));
  console.log(`  raw results → ${args.json}\n`);
}
