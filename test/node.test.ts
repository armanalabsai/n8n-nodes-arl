import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { keccak256, stringToHex } from "viem";

import {
  ArlJobError,
  ESCROWS,
  checkAddress,
  openArlTask,
  parseAmount,
  parseJobId,
  toBytes32,
} from "../lib/jobs.ts";

// The node and the credential are loaded from the build (`npm test` builds first): n8n loads
// them the same way, as CommonJS with n8n-workflow provided at run time.
interface Option {
  name: string;
  value: string;
  action?: string;
  description?: string;
}
interface Property {
  name: string;
  default?: unknown;
  options?: Option[];
  typeOptions?: { password?: boolean };
  displayOptions?: { show?: Record<string, string[]> };
}
const built = createRequire(import.meta.url);
const { Arl } = built("../dist/nodes/Arl/Arl.node.js") as {
  Arl: new () => {
    description: {
      icon: unknown;
      inputs: string[];
      credentials: unknown;
      properties: Property[];
    };
    execute(this: unknown): Promise<unknown>;
  };
};
const { ArlWalletApi } = built(
  "../dist/credentials/ArlWalletApi.credentials.js",
) as {
  ArlWalletApi: new () => {
    name: string;
    test?: unknown;
    properties: Property[];
  };
};

describe("inputs", () => {
  it("hashes text and keeps a 32-byte hash", () => {
    assert.equal(toBytes32("report.pdf"), keccak256(stringToHex("report.pdf")));
    const h = `0x${"ab".repeat(32)}`;
    assert.equal(toBytes32(h), h);
    assert.throws(() => toBytes32("  "), ArlJobError);
  });

  it("reads amounts in token units", () => {
    assert.equal(parseAmount("10", 18), 10n * 10n ** 18n);
    assert.equal(parseAmount("2.5", 6), 2_500_000n);
    for (const bad of ["0", "-1", "1e3", "abc", ""])
      assert.throws(() => parseAmount(bad, 18));
  });

  it("reads job ids", () => {
    assert.equal(parseJobId("7"), 7n);
    assert.equal(parseJobId(12), 12n);
    for (const bad of ["0", "-3", "1.5", "x", ""])
      assert.throws(() => parseJobId(bad));
  });

  it("checks addresses", () => {
    assert.equal(
      checkAddress(" 0x9aE99bF9a59aF47E81346B7c0b93Cd2B610455fC ", "x"),
      "0x9aE99bF9a59aF47E81346B7c0b93Cd2B610455fC",
    );
    assert.throws(() => checkAddress("0x1234", "the provider"), /the provider/);
  });

  it("points at the Base Mainnet escrows", () => {
    assert.equal(ESCROWS.ARL, "0xa45f9eCC89444CbDdF84A17c0ff520C56Bea735f");
    assert.equal(ESCROWS.USDC, "0xcF00D2Df276D179234A75582eCaa9185342A61B8");
  });
});

describe("open task", () => {
  // Every input is checked before the RPC is touched: this client throws if it is used.
  const offline = new Proxy(
    {},
    {
      get() {
        throw new Error("the RPC was used");
      },
    },
  );
  const c = { publicClient: offline, walletClient: offline } as never;
  const task = { spec: "arl-task/1", payment: { token: "ARL", budget: "1" } };
  const base = {
    task: JSON.stringify(task),
    taskUri: "https://example.com/task.json",
    provider: "0x2222222222222222222222222222222222222222",
    committee: "0x3333333333333333333333333333333333333333",
  };

  it("refuses bad input before sending anything", async () => {
    for (const [bad, why] of [
      [{ task: "{not json" }, /not valid JSON/],
      [
        { task: JSON.stringify({ ...task, payment: { token: "DAI" } }) },
        /ARL" or "USDC/,
      ],
      [{ taskUri: "http://example.com/task.json" }, /https/],
      [{ committee: "0x1234" }, /committee member 1/],
      [{ provider: "nobody" }, /the provider/],
    ] as const) {
      await assert.rejects(openArlTask(c, { ...base, ...bad }), why);
    }
  });

  it("accepts the task as an object too", async () => {
    await assert.rejects(openArlTask(c, { ...base, task }), /the RPC was used/);
  });
});

describe("node description", () => {
  const node = new Arl();
  const ops = node.description.properties
    .filter((p) => p.name === "operation")
    .flatMap((p) => p.options ?? []);
  const values = new Set(ops.map((o) => o.value));

  it("offers the job lifecycle", () => {
    assert.deepEqual(
      [...values],
      [
        "claimRefund",
        "complete",
        "create",
        "fund",
        "get",
        "reject",
        "setBudget",
        "submit",
        "openTask",
        "checkVerdict",
        "agentScore",
      ],
    );
    for (const o of ops) assert.ok(o.action && o.description, o.value);
  });

  it("groups operations by resource, as n8n asks of a node with more than five", () => {
    const resource = node.description.properties.find(
      (p) => p.name === "resource",
    );
    assert.deepEqual(
      resource?.options?.map((o) => o.value),
      ["job", "task", "verification"],
    );
    for (const p of node.description.properties.filter(
      (x) => x.name === "operation",
    )) {
      const names = (p.options ?? []).map((o) => o.name);
      assert.deepEqual(
        names,
        [...names].sort(),
        "operations are listed alphabetically",
      );
      assert.equal(p.displayOptions?.show?.resource?.length, 1);
    }
    assert.deepEqual(node.description.inputs, ["main"]);
    assert.deepEqual(node.description.icon, {
      light: "file:arl.svg",
      dark: "file:arl.dark.svg",
    });
  });

  it("shows every field only for operations that exist", () => {
    for (const p of node.description.properties) {
      for (const op of p.displayOptions?.show?.operation ?? [])
        assert.ok(values.has(op), op);
    }
  });

  it("uses the wallet credential, which hides the key", () => {
    assert.deepEqual(node.description.credentials, [
      {
        name: "arlWalletApi",
        required: true,
        displayOptions: { show: { resource: ["job", "task"] } },
      },
    ]);
    const cred = new ArlWalletApi();
    assert.equal(cred.name, "arlWalletApi");
    assert.ok(
      cred.test,
      "the credential can be tested against its RPC endpoint",
    );
    const key = cred.properties.find((p) => p.name === "privateKey");
    assert.equal(key?.typeOptions?.password, true);
    assert.equal(
      cred.properties.find((p) => p.name === "rpcUrl")?.default,
      "https://mainnet.base.org",
    );
  });

  it("ships a valid hire-an-agent example workflow with placeholder credentials", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const raw = readFileSync(
      join(here, "../examples/hire-an-agent.json"),
      "utf8",
    );
    const wf = JSON.parse(raw) as {
      name: string;
      nodes: {
        name: string;
        type: string;
        typeVersion: number;
        parameters: Record<string, unknown>;
        credentials?: Record<string, { id: string; name: string }>;
      }[];
    };
    const arlNodes = wf.nodes.filter((n) => n.type === "n8n-nodes-arl.arl");
    assert.ok(arlNodes.length >= 6);
    const seenOps = new Set(
      arlNodes.map((n) => String(n.parameters.operation)),
    );
    for (const op of [
      "create",
      "setBudget",
      "fund",
      "submit",
      "complete",
      "reject",
    ]) {
      assert.ok(seenOps.has(op), op);
      assert.ok(values.has(op), op);
    }
    for (const n of arlNodes) {
      assert.equal(n.typeVersion, 1);
      assert.ok(n.credentials?.arlWalletApi?.id.startsWith("REPLACE_WITH_"));
    }
  });

  it("ships wallet-free verification examples that only use known operations", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    for (const file of [
      "check-agent-before-hiring.json",
      "agent-watchlist.json",
    ]) {
      const wf = JSON.parse(
        readFileSync(join(here, "../examples", file), "utf8"),
      ) as {
        nodes: {
          name: string;
          type: string;
          typeVersion: number;
          parameters: Record<string, unknown>;
          credentials?: Record<string, unknown>;
        }[];
        connections: Record<string, { main: { node: string }[][] }>;
      };
      const names = new Set(wf.nodes.map((n) => n.name));
      assert.equal(names.size, wf.nodes.length, file);
      for (const [from, c] of Object.entries(wf.connections)) {
        assert.ok(names.has(from), from);
        for (const outputs of c.main)
          for (const o of outputs) assert.ok(names.has(o.node), o.node);
      }
      const arlNodes = wf.nodes.filter((n) => n.type === "n8n-nodes-arl.arl");
      assert.ok(arlNodes.length >= 1, file);
      for (const n of arlNodes) {
        assert.equal(n.typeVersion, 1);
        assert.equal(n.parameters.resource, "verification");
        assert.equal(n.parameters.operation, "agentScore");
        assert.ok(values.has("agentScore"));
        assert.ok(String(n.parameters.agentId).length > 0);
        assert.equal(n.credentials, undefined, file);
      }
      assert.ok(
        wf.nodes.some((n) => n.type === "n8n-nodes-base.manualTrigger"),
        file,
      );
    }
  });
});

describe("the node as an AI agent tool", () => {
  const ctx = (type: string, operation: string) => ({
    getNode: () => ({ type, name: "ARL" }),
    getInputData: () => [{ json: {} }],
    getNodeParameter: (name: string) => (name === "operation" ? operation : ""),
    getCredentials: () => Promise.reject(new Error("credentials were read")),
    continueOnFail: () => false,
  });

  it("refuses every money operation before it reads the wallet", async () => {
    for (const op of [
      "fund",
      "complete",
      "reject",
      "openTask",
      "setBudget",
      "create",
    ]) {
      await assert.rejects(
        new Arl().execute.call(ctx("n8n-nodes-arl.arlTool", op)),
        /not available to an AI agent/,
        op,
      );
    }
  });

  it("leaves the same operations to an ordinary workflow step", async () => {
    await assert.rejects(
      new Arl().execute.call(ctx("n8n-nodes-arl.arl", "fund")),
      /credentials were read/,
    );
  });
});
