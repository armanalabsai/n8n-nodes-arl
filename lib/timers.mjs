// Timers for the bundled libraries, built on n8n's own sleep helper. n8n does not allow a verified
// community node to call the global setTimeout or clearTimeout, and the bundled Ethereum client
// uses both for request timeouts and retries; the build (build.mjs) points those calls here.
// Only `sleep` is used: it exists in every n8n-workflow release, while `sleepWithAbort` is missing
// from current ones (n8n 2.48), where a node installed from npm failed with "sleepWithAbort is not
// a function". Clearing a timer marks it cancelled, so its callback never runs.
import { sleep } from "n8n-workflow";

export function arlSetTimeout(callback, ms = 0, ...args) {
  const handle = { cancelled: false };
  void sleep(ms).then(() => {
    if (!handle.cancelled) callback(...args);
  });
  return handle;
}

export function arlClearTimeout(handle) {
  if (handle && typeof handle === "object") handle.cancelled = true;
}

/** Stands in for the global object where a bundled library only probes it for browser features. */
export const arlGlobal = Object.freeze({});
