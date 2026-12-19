// Where an arl-task/1 task is opened: the jobs escrow and verified evaluator for each payment token
// on Base Mainnet (docs/mainnet-services.md). One place to change when the escrows are redeployed.

import type { Address } from "viem";

import type { Token } from "./task.ts";

export interface TaskDeployment {
  chainId: number;
  /** The token the escrow is paid in. */
  token: Address;
  /** ARLJobs paid in `token`. */
  jobs: Address;
  /** ARLVerifiedEvaluator bound to `jobs`. */
  evaluator: Address;
  /** The evaluator's arbiter (the Arbiter Safe); it may not be client, provider or member. */
  arbiter: Address;
}

const ARBITER_SAFE: Address = "0x8FF6c3aD0991Ac848BFf5d0acD78BBc5e190466f";

/** The ARL token and Circle's native USDC on Base Mainnet (public contract addresses). */
const ARL_ADDRESS: Address = "0xde91E6f39D50bBd875f831dcc1134A3D7f3aaDb4";
const USDC_ADDRESS: Address = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

/** Base Mainnet: the v11 escrows and evaluators, live 19 December 2026 (nonces 81 to 84). */
export const BASE_MAINNET_TASK_DEPLOYMENTS: Record<Token, TaskDeployment> = {
  ARL: {
    chainId: 8453,
    token: ARL_ADDRESS,
    jobs: "0xb1Ce4aad231F35fEDa052a0baBD997153B8E69D1",
    evaluator: "0xb4e5957Db8A5718c5ed30249570dB11CD7A3d6b0",
    arbiter: ARBITER_SAFE,
  },
  USDC: {
    chainId: 8453,
    token: USDC_ADDRESS,
    jobs: "0x5c1F7cD72B9Bd215D2b10f1517a41af5C816B39f",
    evaluator: "0xE139D5822Ef69be67427b0AA60C1572f3A0a909b",
    arbiter: ARBITER_SAFE,
  },
};

/** The deployment a task paid in `token` uses on `chainId`, or undefined (local chains). */
export function taskDeployment(
  chainId: number,
  token: Token,
): TaskDeployment | undefined {
  return chainId === 8453 ? BASE_MAINNET_TASK_DEPLOYMENTS[token] : undefined;
}
