export interface KeyManager {
  saveData(
    name: string,
    data: string,
    password: string | null,
    success: () => void,
    error: () => void,
  ): void;
  getData(
    alias: { name: string; packageId: string },
    password?: string | null,
  ): string;
  removeData(alias: { name: string; packageId: string }): void;
}
export interface TizenRuntime {
  keymanager?: KeyManager;
  application?: {
    getCurrentApplication(): { appInfo: { packageId: string }; exit(): void };
  };
  tvinputdevice?: {
    getSupportedKeys(): { name: string }[];
    registerKey(name: string): void;
  };
  systeminfo?: { getCapability(name: string): unknown };
  tvaudiocontrol?: { setMute(mute: boolean): void; isMute(): boolean };
}
export interface AvTrack {
  type: string;
  index: number;
  extra_info?: string;
}
export interface AvPlay {
  open(url: string): void;
  close(): void;
  prepareAsync(success: () => void, error: () => void): void;
  setListener(listener: Record<string, (...args: any[]) => void>): void;
  setDisplayRect(x: number, y: number, w: number, h: number): void;
  setDisplayMethod(method: string): void;
  play(): void;
  pause(): void;
  stop(): void;
  getState(): string;
  getDuration(): number;
  getCurrentTime(): number;
  seekTo(ms: number, success?: () => void, error?: () => void): void;
  getTotalTrackInfo(): AvTrack[];
  setSelectTrack(type: string, index: number): void;
  setSilentSubtitle(silent: boolean): void;
}
declare global {
  interface Window {
    tizen?: TizenRuntime;
    webapis?: {
      avplay?: AvPlay;
      appcommon?: { setScreenSaver(state: number): void };
      productinfo?: { getVersion(): string };
    };
  }
}
export class SecureStore {
  private memory = new Map<string, string>();
  constructor(
    private manager?: KeyManager,
    private packageId = "",
  ) {}
  get persistent() {
    return !!this.manager && !!this.packageId;
  }
  async set(name: string, value: unknown) {
    const serialized = JSON.stringify(value);
    if (!this.persistent) {
      this.memory.set(name, serialized);
      return;
    }
    await new Promise<void>((resolve, reject) =>
      this.manager!.saveData(name, serialized, null, resolve, () =>
        reject(new Error("Secure storage unavailable")),
      ),
    );
  }
  get<T>(name: string): T | undefined {
    try {
      const value = this.persistent
        ? this.manager!.getData({ name, packageId: this.packageId }, null)
        : this.memory.get(name);
      return value ? (JSON.parse(value) as T) : undefined;
    } catch {
      return undefined;
    }
  }
  remove(name: string) {
    this.memory.delete(name);
    if (this.persistent) {
      try {
        this.manager!.removeData({ name, packageId: this.packageId });
      } catch {
        /* Absent alias is already removed. */
      }
    }
  }
}
export function makeSecureStore(): SecureStore {
  const runtime = window.tizen;
  let packageId = "";
  try {
    packageId =
      runtime?.application?.getCurrentApplication().appInfo.packageId || "";
  } catch {
    /* Memory-only fallback. */
  }
  return new SecureStore(runtime?.keymanager, packageId);
}
export function registerKeys() {
  const input = window.tizen?.tvinputdevice;
  if (!input) return;
  const names = [
    "MediaPlay",
    "MediaPause",
    "MediaPlayPause",
    "MediaStop",
    "MediaRewind",
    "MediaFastForward",
    "ChannelUp",
    "ChannelDown",
    "ColorF0Red",
    "Menu",
  ];
  try {
    for (const key of input.getSupportedKeys())
      if (names.includes(key.name)) {
        try {
          input.registerKey(key.name);
        } catch {
          /* Unsupported optional key. */
        }
      }
  } catch {
    /* Arrows and Return still work. */
  }
}
export function moveFocus(
  elements: HTMLElement[],
  active: HTMLElement,
  key: string,
): HTMLElement | undefined {
  const a = active.getBoundingClientRect();
  const ax = a.left + a.width / 2,
    ay = a.top + a.height / 2;
  const horizontal = key === "ArrowLeft" || key === "ArrowRight";
  const positive = key === "ArrowRight" || key === "ArrowDown";
  let chosen: HTMLElement | undefined;
  let best = Infinity;
  for (const element of elements) {
    if (
      element === active ||
      element.hasAttribute("disabled") ||
      element.getClientRects().length === 0
    )
      continue;
    const b = element.getBoundingClientRect();
    const dx = b.left + b.width / 2 - ax,
      dy = b.top + b.height / 2 - ay;
    const primary = horizontal ? dx : dy,
      secondary = Math.abs(horizontal ? dy : dx);
    if (positive ? primary <= 2 : primary >= -2) continue;
    const overlap = horizontal
      ? b.top < a.bottom && b.bottom > a.top
      : b.left < a.right && b.right > a.left;
    const score = Math.abs(primary) + secondary * 3 + (overlap ? 0 : 1000);
    if (score < best) {
      best = score;
      chosen = element;
    }
  }
  return chosen;
}
