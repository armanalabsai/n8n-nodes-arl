// The ARL node for n8n: escrowed jobs on Base Mainnet, paid in ARL or USDC. A workflow creates a
// job, agrees the budget, funds it (the approval is automatic), hands in the work and settles it,
// each as one operation; Open Task does all of it for an arl-task/1 task with a validator
// committee. See packages/n8n-nodes-arl/README.md.

import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";

import {
  ESCROWS,
  createJob,
  fundJob,
  getJob,
  openArlTask,
  parseJobId,
  setBudget,
  settleJob,
  submitWork,
  type Clients,
} from "../../lib/jobs.ts";
import {
  NodeConnectionTypes,
  NodeOperationError,
  type IDataObject,
  type IExecuteFunctions,
  type INodeExecutionData,
  type INodeType,
  type INodeTypeDescription,
} from "n8n-workflow";

const withJobId = [
  "setBudget",
  "fund",
  "submit",
  "complete",
  "reject",
  "claimRefund",
  "get",
] as const;

/** Operations that move money or decide a job; never run for an AI agent as a tool. */
const MONEY_OPERATIONS = new Set([
  "openTask",
  "create",
  "setBudget",
  "fund",
  "submit",
  "complete",
  "reject",
  "claimRefund",
]);

export class Arl implements INodeType {
  description: INodeTypeDescription = {
    displayName: "ARL",
    name: "arl",
    icon: { light: "file:arl.svg", dark: "file:arl.dark.svg" },
    group: ["transform"],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description:
      "Verify AI agent work before you pay: signed validator verdicts, verified agent scores and escrowed jobs on Base",
    defaults: { name: "ARL" },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    usableAsTool: true,
    credentials: [
      {
        name: "arlWalletApi",
        required: true,
        // The read-only Verification operations call the public Agent API and need no wallet.
        displayOptions: { show: { resource: ["job", "task"] } },
      },
    ],
    properties: [
      {
        displayName: "Resource",
        name: "resource",
        type: "options",
        noDataExpression: true,
        default: "job",
        options: [
          {
            name: "Job",
            value: "job",
            description: "An escrowed job between two wallets",
          },
          {
            name: "Task",
            value: "task",
            description: "An arl-task/1 task checked by a validator committee",
          },
          {
            name: "Verification",
            value: "verification",
            description:
              "Check work without escrow, and read an agent's verified record (read-only)",
          },
        ],
      },
      {
        displayName: "Operation",
        name: "operation",
        type: "options",
        noDataExpression: true,
        default: "create",
        displayOptions: { show: { resource: ["job"] } },
        options: [
          {
            name: "Claim Refund",
            value: "claimRefund",
            action: "Claim the refund of an expired job",
            description: "After the deadline, return the escrow to the client",
          },
          {
            name: "Complete",
            value: "complete",
            action: "Complete a job",
            description: "Evaluator accepts: the provider is paid",
          },
          {
            name: "Create",
            value: "create",
            action: "Create a job",
            description: "Post a job for a provider",
          },
          {
            name: "Fund",
            value: "fund",
            action: "Fund a job",
            description: "Client escrows the budget (approves automatically)",
          },
          {
            name: "Get",
            value: "get",
            action: "Get a job",
            description: "Read a job and its status",
          },
          {
            name: "Reject",
            value: "reject",
            action: "Reject a job",
            description: "Evaluator rejects: the client is refunded",
          },
          {
            name: "Set Budget",
            value: "setBudget",
            action: "Set the budget of a job",
            description: "Client or provider proposes the price",
          },
          {
            name: "Submit Work",
            value: "submit",
            action: "Submit work for a job",
            description: "Provider hands in the result",
          },
        ],
      },
      {
        displayName: "Operation",
        name: "operation",
        type: "options",
        noDataExpression: true,
        default: "openTask",
        displayOptions: { show: { resource: ["task"] } },
        options: [
          {
            name: "Open",
            value: "openTask",
            action: "Open a task as a verified job",
            description:
              "Validate an arl-task/1 task, then create, configure and fund it with a validator committee",
          },
        ],
      },
      {
        displayName: "Operation",
        name: "operation",
        type: "options",
        noDataExpression: true,
        default: "checkVerdict",
        displayOptions: { show: { resource: ["verification"] } },
        options: [
          {
            name: "Check Verdict",
            value: "checkVerdict",
            action: "Check signed validator verdicts",
            description:
              "Decide approved, rejected or undecided from the verdicts staked ARL validators signed; your payments stay on your own rails",
          },
          {
            name: "Get Agent Score",
            value: "agentScore",
            action: "Get the verified score of an agent",
            description:
              "An agent's arl-reputation/1 score and outcomes, by its ERC-8004 agent ID",
          },
        ],
      },
      {
        displayName: "Signatures (JSON)",
        name: "signatures",
        type: "json",
        default: "[]",
        required: true,
        displayOptions: { show: { operation: ["checkVerdict"] } },
        description:
          "The signed verdicts (arl-attestation/1) the validators returned, as a JSON array",
      },
      {
        displayName: "Request ID",
        name: "requestId",
        type: "string",
        default: "",
        required: true,
        displayOptions: { show: { operation: ["checkVerdict"] } },
        description:
          "Your ID for the request: 32 bytes of hex (0x + 64 characters)",
      },
      {
        displayName: "Spec Hash",
        name: "specHash",
        type: "string",
        default: "",
        required: true,
        displayOptions: { show: { operation: ["checkVerdict"] } },
        description:
          "Hash of the task's re-execution spec (0x + 64 characters)",
      },
      {
        displayName: "Deliverable",
        name: "deliverable",
        type: "string",
        default: "",
        required: true,
        displayOptions: { show: { operation: ["checkVerdict"] } },
        description: "Hash of the result you received (0x + 64 characters)",
      },
      {
        displayName: "Agent ID",
        name: "agentId",
        type: "string",
        default: "",
        required: true,
        displayOptions: { show: { operation: ["agentScore"] } },
        description: "The agent's ERC-8004 identity number on Base",
      },
      {
        displayName: "Payment Token",
        name: "escrow",
        type: "options",
        default: "ARL",
        options: [
          { name: "ARL", value: "ARL" },
          { name: "USDC", value: "USDC" },
        ],
        description: "Which escrow holds the job: paid in ARL or in USDC",
        displayOptions: { show: { operation: ["create", ...withJobId] } },
      },
      {
        displayName: "Job ID",
        name: "jobId",
        type: "string",
        default: "",
        required: true,
        displayOptions: { show: { operation: [...withJobId] } },
      },
      {
        displayName: "Provider Address",
        name: "provider",
        type: "string",
        default: "",
        required: true,
        placeholder: "0x…",
        description: "The wallet that does the work and is paid",
        displayOptions: { show: { operation: ["create", "openTask"] } },
      },
      {
        displayName: "Task",
        name: "task",
        type: "string",
        default: "",
        required: true,
        placeholder: '{ "spec": "arl-task/1", … }',
        description:
          "The arl-task/1 task as JSON. Its payment token picks the escrow; its policy sets the checks.",
        displayOptions: { show: { operation: ["openTask"] } },
      },
      {
        displayName: "Task URI",
        name: "taskUri",
        type: "string",
        default: "",
        required: true,
        placeholder: "https://example.com/task.json",
        description:
          "Where anyone can fetch the same task document (https or ipfs)",
        displayOptions: { show: { operation: ["openTask"] } },
      },
      {
        displayName: "Committee",
        name: "committee",
        type: "string",
        default: "",
        required: true,
        placeholder: "0x…, 0x…, 0x…",
        description:
          "Staked validator addresses, as many as the task's committee size",
        displayOptions: { show: { operation: ["openTask"] } },
      },
      {
        displayName: "Evaluator Address",
        name: "evaluator",
        type: "string",
        default: "",
        placeholder: "Leave empty to approve the work yourself",
        description:
          "Who accepts or rejects the work. Empty means this wallet.",
        displayOptions: { show: { operation: ["create"] } },
      },
      {
        displayName: "Hours Until Deadline",
        name: "hours",
        type: "number",
        default: 24,
        typeOptions: { minValue: 1 },
        description:
          "After the deadline the escrow can only go back to the client",
        displayOptions: { show: { operation: ["create"] } },
      },
      {
        displayName: "Description",
        name: "description",
        type: "string",
        default: "",
        description:
          "What the job is (up to 1,024 bytes), or a link to a brief",
        displayOptions: { show: { operation: ["create"] } },
      },
      {
        displayName: "Amount",
        name: "amount",
        type: "string",
        default: "",
        required: true,
        placeholder: "10",
        description: "In token units: 10 means 10 ARL (or 10 USDC)",
        displayOptions: { show: { operation: ["setBudget"] } },
      },
      {
        displayName: "Deliverable",
        name: "deliverable",
        type: "string",
        default: "",
        required: true,
        description:
          "The result, a link to it, or its 32-byte hash. Text is hashed; only the hash goes on chain.",
        displayOptions: { show: { operation: ["submit"] } },
      },
      {
        displayName: "Reason",
        name: "reason",
        type: "string",
        default: "",
        description: "Optional note, hashed on chain",
        displayOptions: { show: { operation: ["complete", "reject"] } },
      },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    // As an AI agent's tool, a message could make the node move money or decide a job. An agent
    // tool may only read; a workflow step runs the money operations.
    if (this.getNode().type.endsWith("Tool")) {
      for (let i = 0; i < this.getInputData().length; i++) {
        const op = String(this.getNodeParameter("operation", i, ""));
        if (MONEY_OPERATIONS.has(op)) {
          throw new NodeOperationError(
            this.getNode(),
            `${op} is not available to an AI agent: run it in a workflow step`,
          );
        }
      }
    }
    // Read-only operations need no wallet: they call the public ARL Agent API.
    const first = String(this.getNodeParameter("operation", 0, ""));
    if (first === "checkVerdict" || first === "agentScore") {
      const out: INodeExecutionData[] = [];
      const items = this.getInputData();
      for (let i = 0; i < items.length; i++) {
        try {
          const operation = String(this.getNodeParameter("operation", i));
          const json = await readVerification(this, operation, i);
          out.push({ json: { operation, ...json }, pairedItem: { item: i } });
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          if (this.continueOnFail())
            out.push({ json: { error: message }, pairedItem: { item: i } });
          else
            throw new NodeOperationError(this.getNode(), message, {
              itemIndex: i,
            });
        }
      }
      return [out];
    }
    const creds = await this.getCredentials("arlWalletApi");
    const key =
      typeof creds.privateKey === "string" ? creds.privateKey.trim() : "";
    const rpcUrl =
      typeof creds.rpcUrl === "string" && creds.rpcUrl
        ? creds.rpcUrl
        : undefined;
    const account = privateKeyToAccount(key as Hex);
    const transport = http(rpcUrl ?? "https://mainnet.base.org");
    const clients = {
      publicClient: createPublicClient({ chain: base, transport }),
      walletClient: createWalletClient({ account, chain: base, transport }),
    } as unknown as Clients;

    const out: INodeExecutionData[] = [];
    const items = this.getInputData();
    for (let i = 0; i < items.length; i++) {
      try {
        const operation = String(this.getNodeParameter("operation", i));
        const token =
          operation === "openTask"
            ? "ARL"
            : String(this.getNodeParameter("escrow", i, "ARL"));
        if (token !== "ARL" && token !== "USDC") {
          throw new NodeOperationError(
            this.getNode(),
            "unknown payment token",
            { itemIndex: i },
          );
        }
        const escrow = ESCROWS[token];
        const param = (name: string) =>
          String(this.getNodeParameter(name, i, ""));
        let json: IDataObject;
        if (operation === "checkVerdict" || operation === "agentScore") {
          json = await readVerification(this, operation, i);
          out.push({ json: { operation, ...json }, pairedItem: { item: i } });
          continue;
        }
        if (operation === "openTask") {
          json = await openArlTask(clients, {
            task: this.getNodeParameter("task", i, "") as string | object,
            taskUri: param("taskUri"),
            provider: param("provider"),
            committee: param("committee"),
          });
        } else if (operation === "create") {
          json = await createJob(clients, escrow, {
            provider: param("provider"),
            evaluator: param("evaluator"),
            hoursUntilDeadline: Number(this.getNodeParameter("hours", i, 24)),
            description: param("description"),
          });
        } else {
          const jobId = parseJobId(param("jobId"));
          if (operation === "setBudget")
            json = await setBudget(clients, escrow, jobId, param("amount"));
          else if (operation === "fund")
            json = await fundJob(clients, escrow, jobId);
          else if (operation === "submit")
            json = await submitWork(
              clients,
              escrow,
              jobId,
              param("deliverable"),
            );
          else if (
            operation === "complete" ||
            operation === "reject" ||
            operation === "claimRefund"
          )
            json = await settleJob(
              clients,
              escrow,
              jobId,
              operation,
              param("reason"),
            );
          else if (operation === "get")
            json = { ...(await getJob(clients, escrow, jobId)) };
          else {
            throw new NodeOperationError(
              this.getNode(),
              `unknown operation ${operation}`,
              {
                itemIndex: i,
              },
            );
          }
          if (operation !== "get") json = { jobId: jobId.toString(), ...json };
        }
        out.push({ json: { operation, ...json }, pairedItem: { item: i } });
      } catch (error) {
        const message =
          error instanceof Error
            ? (error.message.split("\n")[0] ?? error.message)
            : String(error);
        if (this.continueOnFail())
          out.push({ json: { error: message }, pairedItem: { item: i } });
        else
          throw new NodeOperationError(this.getNode(), message, {
            itemIndex: i,
          });
      }
    }
    return [out];
  }
}

const AGENT_API = "https://arlcoin.io/api/v1";
const BYTES32 = /^0x[0-9a-fA-F]{64}$/;

/** The read-only Verification operations, over the public ARL Agent API. */
async function readVerification(
  ctx: IExecuteFunctions,
  operation: string,
  i: number,
): Promise<IDataObject> {
  if (operation === "agentScore") {
    const agentId = String(ctx.getNodeParameter("agentId", i, "")).trim();
    if (!/^[0-9]{1,78}$/.test(agentId)) {
      throw new NodeOperationError(
        ctx.getNode(),
        "Agent ID must be a whole number",
        {
          itemIndex: i,
        },
      );
    }
    return (await ctx.helpers.httpRequest({
      method: "GET",
      url: `${AGENT_API}/agents/${agentId}/score`,
      json: true,
    })) as IDataObject;
  }
  const param = (name: string) =>
    String(ctx.getNodeParameter(name, i, "")).trim();
  for (const name of ["requestId", "specHash", "deliverable"]) {
    if (!BYTES32.test(param(name))) {
      throw new NodeOperationError(
        ctx.getNode(),
        `${name} must be 0x + 64 hex characters`,
        {
          itemIndex: i,
        },
      );
    }
  }
  const raw = ctx.getNodeParameter("signatures", i, "[]");
  const signatures: unknown =
    typeof raw === "string" ? JSON.parse(raw || "[]") : raw;
  if (!Array.isArray(signatures)) {
    throw new NodeOperationError(
      ctx.getNode(),
      "Signatures must be a JSON array",
      {
        itemIndex: i,
      },
    );
  }
  return (await ctx.helpers.httpRequest({
    method: "POST",
    url: `${AGENT_API}/verdicts/check`,
    body: {
      signatures,
      requestId: param("requestId"),
      specHash: param("specHash"),
      deliverable: param("deliverable"),
    },
    json: true,
  })) as IDataObject;
}
