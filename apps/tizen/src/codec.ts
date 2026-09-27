let worker: Worker | undefined;
let sequence = 0;
const pending = new Map<
  number,
  { resolve: (value: any) => void; reject: (error: Error) => void }
>();
export function startCodec() {
  if (typeof Worker === "undefined") return;
  try {
    worker = new Worker("catalog-worker.js");
    worker.onmessage = (event) => {
      const task = pending.get(event.data.id);
      if (!task) return;
      pending.delete(event.data.id);
      event.data.error
        ? task.reject(new Error("Invalid catalog payload"))
        : task.resolve(event.data.value);
    };
    worker.onerror = () => {
      for (const task of pending.values())
        task.reject(new Error("Catalog worker unavailable"));
      pending.clear();
      worker?.terminate();
      worker = undefined;
    };
  } catch {
    worker = undefined;
  }
}
export function decodeJson(text: string): Promise<any> {
  return work("parse", text);
}
export function encodeJson(value: unknown): Promise<string> {
  return work("stringify", value);
}
function work(operation: string, value: unknown): Promise<any> {
  if (!worker)
    return new Promise((resolve, reject) =>
      setTimeout(() => {
        try {
          resolve(
            operation === "parse"
              ? JSON.parse(value as string)
              : JSON.stringify(value),
          );
        } catch (error) {
          reject(error);
        }
      }, 0),
    );
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, operation, value });
  });
}
