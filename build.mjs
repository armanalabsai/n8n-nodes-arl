// Builds dist/ for n8n: each node and credential as one CommonJS file with its libraries bundled
// in, so the published package has no runtime dependencies, plus the icon next to the node.
import { build } from "esbuild";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
const entries = [
  ["nodes/Arl/Arl.node.ts", "dist/nodes/Arl/Arl.node.js"],
  ["credentials/ArlWalletApi.credentials.ts", "dist/credentials/ArlWalletApi.credentials.js"],
];
for (const [from, to] of entries) {
  await build({
    entryPoints: [from],
    outfile: to,
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    logLevel: "warning",
  });
}
copyFileSync("nodes/Arl/arl.svg", "dist/nodes/Arl/arl.svg");
// dist/ is CommonJS (n8n loads nodes with require), whatever the package type says.
mkdirSync("dist", { recursive: true });
writeFileSync("dist/package.json", '{ "type": "commonjs" }\n');
console.log("built dist/ (nodes/Arl, credentials)");
