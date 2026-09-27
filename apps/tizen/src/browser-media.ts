import type Hls from "hls.js";
import type { BrowserMedia } from "./player.ts";
let loading: Promise<typeof Hls> | undefined;
function library(): Promise<typeof Hls> {
  if (!loading)
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "hls.min.js";
      script.onload = () =>
        resolve((window as unknown as { Hls: typeof Hls }).Hls);
      script.onerror = () => {
        loading = undefined;
        script.remove();
        reject(new Error("Playback library unavailable"));
      };
      document.head.appendChild(script);
    });
  return loading;
}

// Loaded only by desktop preview, on the first HLS playback. Samsung uses AVPlay.
export class BrowserHls implements BrowserMedia {
  private hls?: Hls;
  private generation = 0;
  async open(
    video: HTMLVideoElement,
    url: string,
    failed: (cause?: unknown) => void,
  ) {
    this.stop();
    const generation = this.generation;
    const Library = await library();
    if (generation !== this.generation) return;
    if (!Library.isSupported()) {
      failed();
      return;
    }
    const hls = (this.hls = new Library({
      enableWorker: true,
      maxBufferLength: 15,
      maxMaxBufferLength: 30,
      backBufferLength: 10,
      maxBufferSize: 20 * 1024 * 1024,
      capLevelToPlayerSize: true,
    }));
    hls.on(Library.Events.ERROR, (_event, data) => {
      if (data.fatal && generation === this.generation) {
        this.stop();
        failed();
      }
    });
    hls.on(Library.Events.MANIFEST_PARSED, () => {
      if (generation === this.generation) void video.play().catch(failed);
    });
    hls.loadSource(url);
    hls.attachMedia(video);
  }
  stop() {
    this.generation++;
    this.hls?.destroy();
    this.hls = undefined;
  }
  tracks() {
    return [
      ...(this.hls?.audioTracks || []).map((track, index) => ({
        type: "AUDIO",
        index,
        extra_info: JSON.stringify({ language: track.lang || track.name }),
      })),
      ...(this.hls?.subtitleTracks || []).map((track, index) => ({
        type: "TEXT",
        index,
        extra_info: JSON.stringify({ language: track.lang || track.name }),
      })),
    ];
  }
  track(type: string, index: number) {
    if (!this.hls) return;
    if (type === "AUDIO") this.hls.audioTrack = index;
    if (type === "TEXT") {
      this.hls.subtitleTrack = index;
      this.hls.subtitleDisplay = true;
    }
  }
  subtitlesOff() {
    if (this.hls) this.hls.subtitleDisplay = false;
  }
}
