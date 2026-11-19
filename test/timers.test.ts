import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

// lib/timers.mjs replaces the bundled libraries' global timers with n8n's sleep helper. It is
// tested through the build, where n8n-workflow resolves as it does inside n8n.
const built = createRequire(import.meta.url);
const bundle = built("node:fs").readFileSync(
  new URL("../dist/nodes/Arl/Arl.node.js", import.meta.url),
  "utf8",
) as string;

describe("bundle", () => {
  it("never calls the global timers or reads the global object", () => {
    assert.equal(/[^.\w]setTimeout\(/.test(bundle), false);
    assert.equal(/[^.\w]clearTimeout\(/.test(bundle), false);
    assert.equal(/globalThis/.test(bundle), false);
    assert.ok(bundle.includes("arlSetTimeout("));
  });

  it("does not bundle n8n-workflow", () => {
    assert.ok(bundle.includes('require("n8n-workflow")'));
  });
});

describe("timers", () => {
  it("runs a callback after the delay and cancels one that is cleared", async () => {
    // Built the way the bundle is: CommonJS, with n8n-workflow left for the host to provide.
    const { build } = await import("esbuild");
    const out = new URL(
      "../node_modules/.cache/arl-timers.cjs",
      import.meta.url,
    );
    await build({
      entryPoints: ["lib/timers.mjs"],
      outfile: fileURLToPath(out),
      bundle: true,
      platform: "node",
      format: "cjs",
      external: ["n8n-workflow"],
      logLevel: "silent",
    });
    const { arlSetTimeout, arlClearTimeout } = built(fileURLToPath(out)) as {
      arlSetTimeout: (f: () => void, ms: number) => unknown;
      arlClearTimeout: (h: unknown) => void;
    };
    let ran = 0;
    let cancelled = 0;
    arlSetTimeout(() => ran++, 20);
    const handle = arlSetTimeout(() => cancelled++, 20);
    arlClearTimeout(handle);
    await new Promise((resolve) => setTimeout(resolve, 120));
    assert.equal(ran, 1);
    assert.equal(cancelled, 0);
  });
});
