// Provider JSON decode and cache serialization run outside the UI thread.
self.onmessage = (event) => {
  const { id, operation, value } = event.data;
  try {
    self.postMessage({
      id,
      value: operation === "parse" ? JSON.parse(value) : JSON.stringify(value),
    });
  } catch {
    self.postMessage({ id, error: true });
  }
};
