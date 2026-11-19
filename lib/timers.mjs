// Timers for the bundled libraries, built on n8n's own sleep helper. n8n does not allow a verified
// community node to call the global setTimeout or clearTimeout, and the bundled Ethereum client
// uses both for request timeouts and retries; the build (build.mjs) points those calls here.
import { sleepWithAbort } from "n8n-workflow";

export function arlSetTimeout(callback, ms = 0, ...args) {
  const controller = new AbortController();
  sleepWithAbort(ms, controller.signal).then(
    () => callback(...args),
    () => undefined,
  );
  return controller;
}

export function arlClearTimeout(handle) {
  if (handle && typeof handle.abort === "function") handle.abort();
}

/** Stands in for the global object where a bundled library only probes it for browser features. */
export const arlGlobal = Object.freeze({});
