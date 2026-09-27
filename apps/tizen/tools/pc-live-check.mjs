import { readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
const mode = process.argv[2] === "lite" ? "lite" : "full";
const config = await readFile(
  new URL("../../../.env.iptv-test", import.meta.url),
  "utf8",
);
const url = config.match(/^IPTV_TEST_URL=(.+)$/m)?.[1]?.trim();
if (!url) throw new Error("Private test configuration missing");
function evaluate(script) {
  // Stdin keeps credentials out of shell arguments and shell history. Never echo raw tool failures.
  const result = spawnSync(
    "cmd.exe",
    ["/d", "/c", "pnpm dlx agent-browser --json eval --stdin"],
    { input: script, encoding: "utf8", timeout: 60000, maxBuffer: 1024 * 1024 },
  );
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    throw new Error("Browser check did not return a safe result");
  }
  if (!parsed.success)
    throw new Error(
      "Browser check failed; inspect the app without exporting credential-bearing network logs",
    );
  return parsed.data.result;
}
function open() {
  const result = spawnSync(
    "cmd.exe",
    ["/d", "/c", "pnpm dlx agent-browser open http://127.0.0.1:8766/"],
    { encoding: "utf8", timeout: 30000 },
  );
  if (result.status)
    throw new Error("Start the local preview before running this check");
}
open();
evaluate(
  `(() => {const p=JSON.parse(localStorage.getItem('nova-tv-preferences')||'{}');p.performance=${JSON.stringify(mode)};p.language='en';localStorage.setItem('nova-tv-preferences',JSON.stringify(p));return true;})()`,
);
open();
evaluate(`(() => {
  window.pcCheck={start:performance.now(),requests:[],longTasks:[],errors:0};
  window.pcWait=async(predicate)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>30000)throw new Error('UI check timed out');await new Promise(r=>setTimeout(r,50));}};
  new PerformanceObserver(list=>list.getEntries().forEach(e=>pcCheck.longTasks.push(Math.round(e.duration)))).observe({entryTypes:['longtask']});
  addEventListener('error',()=>pcCheck.errors++);addEventListener('unhandledrejection',()=>pcCheck.errors++);
  const original=fetch;window.fetch=async(...args)=>{const u=new URL(args[0],location.href);pcCheck.requests.push(u.searchParams.get('action')||(u.pathname.endsWith('player_api.php')?'authenticate':'other'));return original(...args);};
  const observer=new MutationObserver(()=>{if(document.querySelector('.sidebar')&&!pcCheck.homeMs){pcCheck.homeMs=Math.round(performance.now()-pcCheck.start);observer.disconnect();}});observer.observe(document.getElementById('app'),{childList:true});
  document.querySelector('[data-action="tab"][data-value="m3u"]').click();
  document.querySelector('input').value=${JSON.stringify(url)};document.querySelector('form').requestSubmit();return true;
})()`);
await new Promise((r) => setTimeout(r, 2000));
evaluate(
  `(async()=>{await pcWait(()=>document.querySelector('.sidebar'));document.querySelector('[data-action="navigate"][data-value="vod"]').click();document.querySelector('.package').click();await pcWait(()=>document.querySelector('.grid .card')&&!document.querySelector('.loading'));return true;})()`,
);
const metrics = evaluate(`(async()=>{
  const cards=document.querySelectorAll('.grid .card');cards[0].focus();const samples=[];
  for(let n=0;n<40;n++){const start=performance.now();document.dispatchEvent(new KeyboardEvent('keydown',{key:n%2?'ArrowLeft':'ArrowRight',bubbles:true,cancelable:true}));await new Promise(requestAnimationFrame);samples.push(performance.now()-start);}
  samples.sort((a,b)=>a-b);const images=Array.from(document.images);
  return {mode:${JSON.stringify(mode)},homeMs:pcCheck.homeMs,authenticationRequests:pcCheck.requests.filter(x=>x==='authenticate').length,cards:cards.length,domNodes:document.querySelectorAll('*').length,images:images.length,artworkStarted:images.filter(x=>x.hasAttribute('src')).length,artworkDeferred:images.filter(x=>x.dataset.src).length,focusToFrameMedianMs:Math.round(samples[20]*10)/10,focusToFrameP95Ms:Math.round(samples[37]*10)/10,longTasks:pcCheck.longTasks,uncaughtErrors:pcCheck.errors,heapMB:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null,hlsLibraryLoaded:!!window.Hls};
})()`);
const warm = evaluate(
  `(async()=>{const requests=pcCheck.requests.length;document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));const started=performance.now();document.querySelector('.package').click();await pcWait(()=>document.querySelector('.grid .card')&&!document.querySelector('.loading'));return {ms:Math.round(performance.now()-started),additionalRequests:pcCheck.requests.length-requests};})()`,
);
metrics.movieColumns = evaluate(
  `(()=>{const cards=Array.from(document.querySelectorAll('.grid .card'));const top=cards[0].getBoundingClientRect().top;return cards.filter(card=>Math.abs(card.getBoundingClientRect().top-top)<2).length;})()`,
);
const report = {
  testedAt: new Date().toISOString(),
  environment:
    "Desktop Chrome, no CPU throttling; focus-to-next-frame is a synthetic keyboard sample",
  ...metrics,
  warmCategory: warm,
};
report.checks = {
  boundedCards:
    metrics.cards > 0 && metrics.cards <= (mode === "lite" ? 36 : 72),
  singleAuthentication: metrics.authenticationRequests === 1,
  cleanRuntime: metrics.uncaughtErrors === 0,
  cachedReopen: warm.additionalRequests === 0,
  androidTvMovieColumns: metrics.movieColumns === Math.min(6, metrics.cards),
  playbackLibraryDeferred: !metrics.hlsLibraryLoaded,
  responsiveFocus: metrics.focusToFrameP95Ms < 50,
};
await writeFile(
  new URL(`../../../docs/tizen-pc-${mode}-metrics.json`, import.meta.url),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
if (Object.values(report.checks).some((passed) => !passed))
  process.exitCode = 1;
