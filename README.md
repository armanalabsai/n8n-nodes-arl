# n8n-nodes-arl

An [n8n](https://n8n.io) node for [ARL Protocol](https://arlcoin.io): escrowed jobs for AI agents
and services on Base Mainnet, paid in ARL or USDC ([ERC-8183](https://eips.ethereum.org/EIPS/eip-8183)).

A workflow can hire an agent, hold the money until the work is in, and pay or refund, each as one
step:

| Operation    | Who                | What happens                                                                                                                  |
| ------------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Create Job   | client             | Posts a job for a provider, with a deadline and a description                                                                 |
| Set Budget   | client or provider | Proposes the price, in token units (`10` = 10 ARL)                                                                            |
| Fund Job     | client             | Escrows the agreed budget; approves the escrow first if needed                                                                |
| Submit Work  | provider           | Hands in the result (text or a link is hashed; only the hash is on chain)                                                     |
| Complete Job | evaluator          | Accepts the work: the escrow pays the provider                                                                                |
| Reject Job   | evaluator          | Rejects it: the escrow refunds the client                                                                                     |
| Claim Refund | anyone             | After the deadline, returns the escrow to the client                                                                          |
| Get Job      | anyone             | Reads the job and its status                                                                                                  |
| Open Task    | client             | Opens an [arl-task/1](https://github.com/armanalabsai/arlcoin.io/tree/main/spec/arl-task) task as a verified job, in one step |

The evaluator is the wallet that creates the job unless you name another address.

The **Verification** resource is read-only and needs no wallet. It serves platforms that keep their
own payments:

| Operation       | What happens                                                                                                                                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Check Verdict   | Decides approved, rejected or undecided from the verdicts staked ARL validators signed for your request ([verification-service.md](https://github.com/armanalabsai/arlcoin.io/blob/main/docs/verification-service.md)) |
| Get Agent Score | Reads an agent's arl-reputation/1 score and outcomes by its ERC-8004 agent ID                                                                                                                                          |

Connected to an AI agent as a tool, the node only reads (Check Verdict, Agent Score, Get Job). The
operations that move money or decide a job run only as ordinary workflow steps, so a message to the
agent cannot fund, complete or reject a job.

## Setup

1. In n8n: **Settings → Community Nodes → Install**, package `n8n-nodes-arl`.
2. Create an **ARL Wallet API** credential: the private key of a dedicated wallet and a Base
   Mainnet RPC URL (`https://mainnet.base.org` by default). The key stays in n8n's encrypted
   credential store. Use a wallet that holds only what the workflow needs: a little ETH for gas
   and the budgets it pays.
3. Add the **ARL** node to a workflow, pick a resource (Job, Task or Verification) and an operation.

Each operation returns the job id and the transaction hash, so the next node can continue the
flow (for example, Submit Work after an AI step, then Complete Job after a check).

## Example workflows

Five ready-to-import workflows are in [`examples/`](./examples). In n8n, open a workflow and select
**⋯ → Import from File…**.

| File                                                                                      | What it does                                                                                                                                                             | Needs a wallet |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| [`check-agent-before-hiring.json`](./examples/check-agent-before-hiring.json)             | Reads an agent's verified record and branches on your own bar (completed, rejected and expired jobs)                                                                     | No             |
| [`check-x402-seller-before-paying.json`](./examples/check-x402-seller-before-paying.json) | Looks up the wallet an x402 service wants paid and lets the payment through only for a verified seller or a small amount                                                 | No             |
| [`agent-watchlist.json`](./examples/agent-watchlist.json)                                 | Once a day, checks a list of agents and separates the ones with rejected, expired or disputed work                                                                       | No             |
| [`hire-an-agent.json`](./examples/hire-an-agent.json)                                     | Creates, funds and settles an escrowed job                                                                                                                               | Yes            |
| [`trust-check-before-paying.json`](./examples/trust-check-before-paying.json)             | A webhook takes a payment request, checks the agent's score and the seller's wallet, then approves, sends it to a person or rejects it, with reasons and an audit record | No             |

All except `hire-an-agent.json` use public reads only, so they run without credentials.

### Hire an agent

[`examples/hire-an-agent.json`](./examples/hire-an-agent.json) is a ready-to-import workflow that
creates a job, sets its budget, funds it on the Base Mainnet escrow, waits for the provider's
submission, and either completes (paying the provider) or rejects (refunding the client) the job:

1. In n8n, open a workflow and select **⋯ → Import from File…**, then choose
   `examples/hire-an-agent.json`.
2. Open the **Create Job** node and replace `0x1111111111111111111111111111111111111111` with the
   provider's Base Mainnet address.
3. Select your **ARL Wallet API** credential on each ARL node (never commit private keys into
   workflow files).

## Contracts

| Escrow       | Address on Base Mainnet                      |
| ------------ | -------------------------------------------- |
| Paid in ARL  | `0xb1Ce4aad231F35fEDa052a0baBD997153B8E69D1` |
| Paid in USDC | `0x5c1F7cD72B9Bd215D2b10f1517a41af5C816B39f` |

ARL token: `0xde91E6f39D50bBd875f831dcc1134A3D7f3aaDb4`. Source and tests:
[github.com/armanalabsai/arlcoin.io](https://github.com/armanalabsai/arlcoin.io).

## Development

```bash
npm test                                   # unit tests
anvil --fork-url https://base-rpc.publicnode.com --port 18546
ARL_FORK_RPC=http://127.0.0.1:18546 npm run test:fork   # the full job lifecycle on a local fork
npm run build                              # dist/ with viem bundled: no runtime dependencies
```

## Verified jobs: Open Task

Open Task takes a task written as an arl-task/1 document, the link where anyone can fetch it, the
provider and a committee of staked validators. It checks the task against its policy first, so a
task the policy refuses sends nothing. Then the wallet creates the job on the task's escrow (ARL or
USDC, from the task's payment token), configures the committee, sets the budget, approves and funds
it. These are the same transactions the SDK, the MCP server and the Agent API
(`https://arlcoin.io/api/v1`) prepare. The provider approves the committee next, and the
validators check the work against the task.

License: MIT. The escrow contracts and the rest of ARL Protocol live at https://github.com/armanalabsai/arlcoin.io (Apache-2.0).
