import { parseTelemetry } from './data.mjs';

self.onmessage = async ({ data }) => {
  try {
    const result = parseTelemetry(await data.blob.text());
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
