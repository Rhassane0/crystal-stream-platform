import { test } from "node:test";
import assert from "node:assert/strict";
import { PlayerController } from "../src/player.ts";
import type { AvPlay } from "../src/platform.ts";
test("browser autoplay policy leaves a resumable player instead of a codec error", async () => {
  const video = {
    addEventListener() {},
    pause() {},
    removeAttribute() {},
    load() {},
    play: () => Promise.reject({ name: "NotAllowedError" }),
  } as unknown as HTMLVideoElement;
  const player = new PlayerController(undefined, video);
  player.open({
    id: "1",
    kind: "vod",
    title: "Movie",
    streamUrl: "https://test.example/movie.mp4",
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(player.state, "paused");
  assert.equal(player.error, "");
  player.stop();
});
test("browser HLS delegates without rewriting provider URLs and tears down on stop", async () => {
  const handlers = new Map<string, () => void>();
  let source = "",
    stopped = 0;
  const video = {
    addEventListener: (event: string, callback: () => void) =>
      handlers.set(event, callback),
    pause() {},
    removeAttribute() {},
    load() {},
    canPlayType: () => "",
    play: () => Promise.resolve(),
  } as unknown as HTMLVideoElement;
  const media = {
    open: async (_video: HTMLVideoElement, url: string) => {
      source = url;
    },
    stop: () => {
      stopped++;
    },
    tracks: () => [],
    track() {},
    subtitlesOff() {},
  };
  const player = new PlayerController(undefined, video, () => {}, 10, media);
  player.open({
    id: "1",
    title: "Test",
    kind: "live",
    streamUrl: "https://provider.example/live.ts",
    browserStreamUrl: "https://provider.example/live.m3u8?token=signed",
  });
  assert.equal(source, "https://provider.example/live.m3u8?token=signed");
  handlers.get("playing")!();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(player.state, "playing");
  const before = stopped;
  player.stop();
  assert.equal(stopped, before + 1);
});
test("a native HLS rejection retries once through HLS.js before failing", async () => {
  const handlers = new Map<string, () => void>();
  const opened: string[] = [];
  const video = {
    addEventListener: (event: string, callback: () => void) =>
      handlers.set(event, callback),
    pause() {},
    removeAttribute() {},
    load() {},
    canPlayType: () => "maybe",
    // Resetting the element aborts the pending native play().
    play: () => Promise.reject({ name: "AbortError" }),
  } as unknown as HTMLVideoElement;
  const media = {
    open: async (_video: HTMLVideoElement, url: string) => {
      opened.push(url);
    },
    stop() {},
    tracks: () => [],
    track() {},
    subtitlesOff() {},
  };
  const player = new PlayerController(undefined, video, () => {}, 1000, media);
  player.open({
    id: "1",
    title: "Channel",
    kind: "live",
    streamUrl: "https://provider.example/live.m3u8",
  });
  handlers.get("error")!();
  assert.deepEqual(opened, ["https://provider.example/live.m3u8"]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.notEqual(player.state, "error");
  handlers.get("error")!();
  assert.equal(player.state, "error");
  player.stop();
});
test("browser pause and waiting events preserve a playback error", () => {
  const handlers = new Map<string, () => void>();
  const video = {
    addEventListener: (event: string, callback: () => void) =>
      handlers.set(event, callback),
    pause() {},
    removeAttribute() {},
    load() {},
    play: () => Promise.resolve(),
  } as unknown as HTMLVideoElement;
  const player = new PlayerController(undefined, video);
  player.open({
    id: "1",
    title: "Test",
    kind: "live",
    streamUrl: "https://test.example/live.ts",
  });
  handlers.get("error")!();
  handlers.get("pause")!();
  handlers.get("waiting")!();
  assert.equal(player.state, "error");
  player.stop();
});
function fake() {
  const calls: string[] = [];
  const prepares: (() => void)[] = [];
  const listeners: Record<string, (...args: any[]) => void>[] = [];
  let state = "NONE";
  const av: AvPlay = {
    open: () => {
      state = "IDLE";
      calls.push("open");
    },
    close: () => {
      state = "NONE";
      calls.push("close");
    },
    prepareAsync: (success) => {
      prepares.push(() => {
        state = "READY";
        success();
      });
    },
    setListener: (listener) => {
      listeners.push(listener);
    },
    setDisplayRect: () => {
      calls.push("rect");
    },
    setDisplayMethod: () => {},
    play: () => {
      state = "PLAYING";
      calls.push("play");
    },
    pause: () => {
      state = "PAUSED";
      calls.push("pause");
    },
    stop: () => {
      state = "IDLE";
      calls.push("stop");
    },
    getState: () => state,
    getDuration: () => 100000,
    getCurrentTime: () => 0,
    seekTo: (_, success) => {
      calls.push("seek");
      success?.();
    },
    getTotalTrackInfo: () => [],
    setSelectTrack: () => {},
    setSilentSubtitle: () => {},
  };
  return { av, calls, prepares, listeners };
}
test("superseded prepare and playback callbacks cannot start an old stream", () => {
  const f = fake();
  const player = new PlayerController(f.av);
  player.open({
    id: "1",
    kind: "live",
    title: "A",
    streamUrl: "https://test.example/a.ts",
  });
  player.open({
    id: "2",
    kind: "live",
    title: "B",
    streamUrl: "https://test.example/b.ts",
  });
  f.prepares[0]();
  assert.equal(f.calls.includes("play"), false);
  f.prepares[1]();
  f.listeners[1].oncurrentplaytime(1000);
  assert.equal(player.state, "playing");
  f.listeners[0].onerror();
  assert.equal(player.state, "playing");
  player.stop();
});
test("preview to fullscreen only changes display rectangle", () => {
  const f = fake();
  const player = new PlayerController(f.av);
  player.open({
    id: "1",
    kind: "live",
    title: "A",
    streamUrl: "https://test.example/a.ts",
  });
  f.prepares[0]();
  player.rect(650, 70, 1200, 675);
  player.rect(0, 0, 1920, 1080);
  assert.equal(f.calls.filter((x) => x === "open").length, 1);
  player.seek(15000);
  assert.equal(f.calls.includes("seek"), false);
  player.stop();
});
test("VOD resumes after prepare, pause releases screen saver inhibition", () => {
  const f = fake();
  const saver: boolean[] = [];
  const player = new PlayerController(f.av, undefined, (value) =>
    saver.push(value),
  );
  player.open(
    {
      id: "1",
      kind: "vod",
      title: "Movie",
      streamUrl: "https://test.example/a.mp4",
    },
    15000,
  );
  f.prepares[0]();
  assert.equal(f.calls.indexOf("seek") < f.calls.indexOf("play"), true);
  player.toggle();
  assert.equal(player.state, "paused");
  assert.equal(saver.at(-1), false);
  player.stop();
  f.listeners[0].oncurrentplaytime(30000);
  assert.equal(player.state, "idle");
});
test("a prepared stream with no playback progress reaches a bounded error", async () => {
  const f = fake();
  const player = new PlayerController(f.av, undefined, () => {}, 10);
  player.open({
    id: "1",
    kind: "live",
    title: "Stalled",
    streamUrl: "https://test.example/stalled.ts",
  });
  f.prepares[0]();
  assert.equal(player.state, "buffering");
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(player.state, "error");
  assert.match(player.error, /timed out/);
  player.stop();
});
