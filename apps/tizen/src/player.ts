import { httpUrl } from "./domain.ts";
import type { Item } from "./domain.ts";
import type { AvPlay, AvTrack } from "./platform.ts";
export type PlaybackState =
  "idle" | "preparing" | "playing" | "paused" | "buffering" | "ended" | "error";
export interface BrowserMedia {
  open(
    video: HTMLVideoElement,
    url: string,
    failed: (cause?: unknown) => void,
  ): Promise<void>;
  stop(): void;
  tracks(): AvTrack[];
  track(type: string, index: number): void;
  subtitlesOff(): void;
}
export class PlayerController {
  state: PlaybackState = "idle";
  position = 0;
  duration = 0;
  item?: Item;
  error = "";
  subtitle = "";
  private generation = 0;
  private watchdog?: ReturnType<typeof setTimeout>;
  private wantsPlay = true;
  private endedSent = false;
  /** Desktop only: a native-HLS rejection gets one retry through HLS.js. */
  private nativeFallback?: () => void;
  onchange: () => void = () => {};
  onended: () => void = () => {};
  constructor(
    private av?: AvPlay,
    private video?: HTMLVideoElement,
    private screenSaver: (playing: boolean) => void = () => {},
    private startupTimeout = 25000,
    private browserMedia?: BrowserMedia,
  ) {
    if (video) {
      video.addEventListener("playing", () => {
        if (!this.item || this.state === "error") return;
        this.nativeFallback = undefined;
        this.clearDeadline();
        this.setState("playing");
      });
      video.addEventListener("waiting", () => {
        if (this.wantsPlay && this.item && this.state !== "error")
          this.setState("buffering");
      });
      video.addEventListener("pause", () => {
        if (this.item && !["ended", "error"].includes(this.state))
          this.setState("paused");
      });
      video.addEventListener("timeupdate", () => {
        if (!this.item || this.state === "error") return;
        this.position = video.currentTime * 1000;
        this.duration = Number.isFinite(video.duration)
          ? video.duration * 1000
          : 0;
        this.onchange();
      });
      video.addEventListener("ended", () => this.end());
      video.addEventListener("error", () => {
        if (this.nativeFallback) this.nativeFallback();
        else if (this.item) this.fail("Playback unavailable in this browser");
      });
    }
  }
  private setState(state: PlaybackState) {
    this.state = state;
    this.screenSaver(
      this.wantsPlay && ["preparing", "playing", "buffering"].includes(state),
    );
    this.onchange();
  }
  private fail(message: string) {
    if (this.state === "error") return;
    this.generation++;
    this.error = message;
    this.clearDeadline();
    this.browserMedia?.stop();
    try {
      this.av?.stop();
    } catch {}
    this.setState("error");
  }
  private end() {
    this.clearDeadline();
    this.setState("ended");
    if (!this.endedSent) {
      this.endedSent = true;
      this.onended();
    }
  }
  private clearDeadline() {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = undefined;
  }
  open(item: Item, resumeMs = 0) {
    if (!item.streamUrl) {
      this.fail("No playable stream");
      return;
    }
    httpUrl(item.streamUrl);
    this.stop();
    this.item = item;
    this.error = "";
    this.subtitle = "";
    this.wantsPlay = true;
    this.endedSent = false;
    this.nativeFallback = undefined;
    const generation = ++this.generation;
    this.setState("preparing");
    this.watchdog = setTimeout(() => {
      if (
        generation === this.generation &&
        !["playing", "paused", "ended"].includes(this.state)
      ) {
        this.fail("Stream startup timed out. Retry or choose another source.");
        try {
          this.av?.stop();
        } catch {}
      }
    }, this.startupTimeout);
    if (!this.av) {
      if (!this.video) {
        this.fail("No playback adapter available");
        return;
      }
      const source = item.browserStreamUrl || item.streamUrl;
      this.video.onloadedmetadata = () => {
        if (
          generation === this.generation &&
          resumeMs > 0 &&
          item.kind !== "live"
        )
          this.video!.currentTime = resumeMs / 1000;
      };
      const failed = (cause?: unknown) => {
        if (generation !== this.generation) return;
        if (
          (cause as { name?: string } | undefined)?.name === "NotAllowedError"
        ) {
          this.clearDeadline();
          this.wantsPlay = false;
          this.setState("paused");
        } else
          this.fail(
            "Stream format unsupported by this browser; test on Samsung TV",
          );
      };
      const hls = /\.m3u8(?:[?#]|$)/i.test(source)
        ? this.browserMedia
        : undefined;
      if (hls && !this.video.canPlayType?.("application/vnd.apple.mpegurl")) {
        void hls.open(this.video, source, failed).catch(failed);
      } else {
        // Newer Chromium builds (Brave, Edge) claim native HLS but reject
        // some provider streams that HLS.js plays; retry once through it.
        let fellBack = false;
        if (hls) {
          const video = this.video;
          this.nativeFallback = () => {
            this.nativeFallback = undefined;
            if (generation !== this.generation) return;
            fellBack = true;
            video.removeAttribute("src");
            video.load();
            void hls.open(video, source, failed).catch(failed);
          };
        }
        this.video.src = source;
        void this.video.play().catch((cause) => {
          if ((cause as { name?: string })?.name === "NotAllowedError")
            failed(cause);
          else if (this.nativeFallback) this.nativeFallback();
          // After a fallback the native play() rejects with AbortError; the
          // HLS.js attempt owns the outcome from here.
          else if (!fellBack) failed(cause);
        });
      }
      return;
    }
    const av = this.av;
    const current =
      (fn: (...args: any[]) => void) =>
      (...args: any[]) => {
        if (generation === this.generation) {
          try {
            fn(...args);
          } catch {
            this.fail("Player operation unavailable");
          }
        }
      };
    try {
      av.open(item.streamUrl);
      av.setListener({
        onbufferingstart: current(() => {
          if (this.wantsPlay) this.setState("buffering");
        }),
        onbufferingcomplete: current(() => {
          if (
            this.wantsPlay &&
            av.getState() === "PLAYING" &&
            this.position > 0
          )
            this.setState("playing");
        }),
        oncurrentplaytime: current((ms: number) => {
          this.clearDeadline();
          this.position = ms;
          this.duration = Math.max(0, av.getDuration());
          if (this.wantsPlay) this.setState("playing");
          else this.onchange();
        }),
        onstreamcompleted: current(() => this.end()),
        onerror: current(() =>
          this.fail(
            "Stream or codec unavailable. Retry or choose another source.",
          ),
        ),
        onsubtitlechange: current((_duration: number, text: string) => {
          this.subtitle = text;
          this.onchange();
        }),
      });
      av.setDisplayRect(0, 0, 1920, 1080);
      av.prepareAsync(
        current(() => {
          this.duration = Math.max(0, av.getDuration());
          const start = current(() => {
            if (this.state === "error") return;
            if (this.wantsPlay) {
              av.play();
              this.setState("buffering");
            } else this.setState("paused");
          });
          if (resumeMs > 0 && item.kind !== "live" && this.duration > 0)
            av.seekTo(
              Math.min(resumeMs, Math.max(0, this.duration - 1000)),
              start,
              start,
            );
          else start();
        }),
        current(() => this.fail("Unable to prepare this stream")),
      );
    } catch {
      this.fail("Player operation unavailable");
    }
  }
  rect(x: number, y: number, width: number, height: number) {
    try {
      if (this.item && this.av && this.av.getState() !== "NONE")
        this.av.setDisplayRect(x, y, width, height);
    } catch {
      this.error = "Unable to resize player";
      this.onchange();
    }
    if (this.video)
      Object.assign(this.video.style, {
        left: x + "px",
        top: y + "px",
        width: width + "px",
        height: height + "px",
      });
  }
  toggle() {
    if (!this.item || !["playing", "paused", "buffering"].includes(this.state))
      return;
    try {
      this.wantsPlay = this.state === "paused";
      if (this.av) {
        const state = this.av.getState();
        if (["READY", "PLAYING", "PAUSED"].includes(state)) {
          this.wantsPlay ? this.av.play() : this.av.pause();
        }
      } else if (this.video) {
        if (this.wantsPlay)
          void this.video
            .play()
            .catch(() => this.fail("Cannot resume playback"));
        else this.video.pause();
      }
      this.setState(this.wantsPlay ? "playing" : "paused");
    } catch {
      this.fail("Cannot change playback state");
    }
  }
  seek(delta: number) {
    // The browser element accepts chained seeks while it buffers the last one
    // (its currentTime is already the pending target); AVPlay does not.
    const states = this.video && !this.av ? ["playing", "paused", "buffering"] : ["playing", "paused"];
    if (
      this.item?.kind === "live" ||
      !this.duration ||
      !states.includes(this.state)
    )
      return;
    const base =
      this.video && !this.av ? this.video.currentTime * 1000 : this.position;
    const position = Math.max(
      0,
      Math.min(this.duration - 1000, base + delta),
    );
    try {
      if (this.av)
        this.av.seekTo(
          position,
          () => {
            this.position = position;
            this.onchange();
          },
          () => this.fail("Seek unavailable"),
        );
      else if (this.video) {
        this.video.currentTime = position / 1000;
        this.position = position;
        this.onchange();
      }
    } catch {
      this.fail("Seek unavailable");
    }
  }
  tracks(): AvTrack[] {
    try {
      return this.av?.getTotalTrackInfo() || this.browserMedia?.tracks() || [];
    } catch {
      return [];
    }
  }
  track(type: string, index: number) {
    try {
      this.av?.setSelectTrack(type, index);
      if (!this.av) this.browserMedia?.track(type, index);
      if (type === "TEXT") this.av?.setSilentSubtitle(false);
    } catch {
      this.fail("This track is unavailable");
    }
  }
  subtitlesOff() {
    this.browserMedia?.subtitlesOff();
    try {
      this.av?.setSilentSubtitle(true);
      this.subtitle = "";
      this.onchange();
    } catch {}
  }
  aspect(fill: boolean) {
    try {
      this.av?.setDisplayMethod(
        fill
          ? "PLAYER_DISPLAY_MODE_FULL_SCREEN"
          : "PLAYER_DISPLAY_MODE_LETTER_BOX",
      );
      if (this.video) this.video.style.objectFit = fill ? "fill" : "contain";
    } catch {}
  }
  retry() {
    if (this.item)
      this.open(this.item, this.item.kind === "live" ? 0 : this.position);
  }
  stop() {
    this.nativeFallback = undefined;
    this.browserMedia?.stop();
    this.generation++;
    this.clearDeadline();
    this.item = undefined;
    this.wantsPlay = false;
    try {
      if (this.av) {
        const state = this.av.getState();
        if (["READY", "PLAYING", "PAUSED"].includes(state)) this.av.stop();
        if (state !== "NONE") this.av.close();
      }
    } catch {
      /* Best-effort platform teardown. */
    }
    if (this.video) {
      this.video.pause();
      this.video.removeAttribute("src");
      this.video.load();
    }
    this.position = 0;
    this.duration = 0;
    this.subtitle = "";
    this.setState("idle");
  }
}
