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

/** Base Mainnet: the v10 (QIV) escrows and evaluators, live 18 December 2026 (nonces 76 to 79). */
export const BASE_MAINNET_TASK_DEPLOYMENTS: Record<Token, TaskDeployment> = {
  ARL: {
    chainId: 8453,
    token: ARL_ADDRESS,
    jobs: "0xDeF617Db8b0B031AD08Ff1F7F83c0c88753E67Ce",
    evaluator: "0xa1EC6b1b64C406D978761CfFCE6cafbBE1D2410E",
    arbiter: ARBITER_SAFE,
  },
  USDC: {
    chainId: 8453,
    token: USDC_ADDRESS,
    jobs: "0xED33E6DB11d2cD639e89dbC9a1f790E45326aA85",
    evaluator: "0x21AC269d680E300986C1CfD9934F8F6aD436f055",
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
