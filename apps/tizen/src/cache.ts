import type { SecureStore } from "./platform.ts";
import { decodeJson, encodeJson } from "./codec.ts";
export interface CacheRecord {
  id: string;
  scope: string;
  touched: number;
  written: number;
  bytes: number;
  iv: number[];
  ciphertext: ArrayBuffer;
}
export interface RecordStore {
  get(id: string): Promise<CacheRecord | undefined>;
  put(record: CacheRecord): Promise<void>;
  all(): Promise<CacheRecord[]>;
  remove(id: string): Promise<void>;
}
export class IndexedRecordStore implements RecordStore {
  private db: Promise<IDBDatabase>;
  constructor() {
    this.db = new Promise((resolve, reject) => {
      const open = indexedDB.open("nova-tv-catalog", 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore("records", { keyPath: "id" });
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(new Error("Catalog cache unavailable"));
    });
  }
  private async operation<T>(
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const tx = db.transaction("records", mode);
      const req = run(tx.objectStore("records"));
      let value: T;
      req.onsuccess = () => {
        value = req.result;
      };
      tx.oncomplete = () => resolve(value);
      tx.onerror = tx.onabort = () =>
        reject(new Error("Catalog cache operation failed"));
    });
  }
  get(id: string) {
    return this.operation<CacheRecord | undefined>("readonly", (store) =>
      store.get(id),
    );
  }
  put(record: CacheRecord) {
    return this.operation("readwrite", (store) => store.put(record)).then(
      () => {},
    );
  }
  all() {
    return this.operation<CacheRecord[]>("readonly", (store) => store.getAll());
  }
  remove(id: string) {
    return this.operation("readwrite", (store) => store.delete(id));
  }
}
export class CatalogDiskCache {
  private key?: CryptoKey;
  private keyTask?: Promise<CryptoKey>;
  private writes = Promise.resolve();
  constructor(
    private secure: SecureStore,
    private store?: RecordStore,
    private maxRecords = 32,
    private maxBytes = 24 * 1024 * 1024,
  ) {}
  private async encryptionKey() {
    if (this.key) return this.key;
    if (this.keyTask) return this.keyTask;
    this.keyTask = this.createKey();
    try {
      return await this.keyTask;
    } finally {
      this.keyTask = undefined;
    }
  }
  private async createKey() {
    let raw = this.secure.get<number[]>("nova-cache-key");
    if (!raw) {
      raw = Array.from(crypto.getRandomValues(new Uint8Array(32)));
      await this.secure.set("nova-cache-key", raw);
    }
    this.key = await crypto.subtle.importKey(
      "raw",
      new Uint8Array(raw),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    );
    return this.key;
  }
  configure(maxRecords: number, maxBytes: number) {
    this.maxRecords = maxRecords;
    this.maxBytes = maxBytes;
  }
  async get<T>(
    scope: string,
    name: string,
    maxAge = Infinity,
  ): Promise<T | undefined> {
    if (!this.store || !this.secure.persistent || !crypto.subtle)
      return undefined;
    const id = scope + ":" + name;
    try {
      const row = await this.store.get(id);
      if (!row || Date.now() - row.written > maxAge) return undefined;
      const bytes = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: new Uint8Array(row.iv),
          additionalData: new TextEncoder().encode(id),
        },
        await this.encryptionKey(),
        row.ciphertext,
      );
      const value = await decodeJson(new TextDecoder().decode(bytes));
      row.touched = Date.now();
      await this.store.put(row);
      return value as T;
    } catch {
      try {
        await this.store.remove(id);
      } catch {}
      return undefined;
    }
  }
  put(scope: string, name: string, value: unknown): Promise<void> {
    this.writes = this.writes
      .catch(() => {})
      .then(async () => {
        if (!this.store || !this.secure.persistent || !crypto.subtle) return;
        const id = scope + ":" + name;
        const text = await encodeJson(value);
        const raw = new TextEncoder().encode(text);
        if (raw.byteLength > this.maxBytes / 2) return;
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ciphertext = await crypto.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(id) },
          await this.encryptionKey(),
          raw,
        );
        await this.store.put({
          id,
          scope,
          touched: Date.now(),
          written: Date.now(),
          bytes: ciphertext.byteLength,
          iv: Array.from(iv),
          ciphertext,
        });
        const records = (await this.store.all()).sort(
          (a, b) => a.touched - b.touched,
        );
        let bytes = records.reduce((sum, row) => sum + row.bytes, 0);
        while (records.length > this.maxRecords || bytes > this.maxBytes) {
          const row = records.shift()!;
          await this.store.remove(row.id);
          bytes -= row.bytes;
        }
      });
    return this.writes;
  }
  async clear(scope: string, prefix = "") {
    await this.writes.catch(() => {});
    if (!this.store) return;
    for (const row of await this.store.all())
      if (row.scope === scope && row.id.startsWith(scope + ":" + prefix))
        await this.store.remove(row.id);
  }
}
