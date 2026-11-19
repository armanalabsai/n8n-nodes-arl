// The wallet the ARL node signs with: a private key kept in n8n's encrypted credential store and
// a Base Mainnet RPC endpoint. Use a dedicated wallet that holds only what the workflow needs.

import type {
  ICredentialTestRequest,
  ICredentialType,
  INodeProperties,
} from "n8n-workflow";

export class ArlWalletApi implements ICredentialType {
  name = "arlWalletApi";
  displayName = "ARL Wallet API";
  documentationUrl = "https://github.com/armanalabsai/n8n-nodes-arl#readme";
  icon = {
    light: "file:../nodes/Arl/arl.svg",
    dark: "file:../nodes/Arl/arl.dark.svg",
  } as const;
  /** Asks the RPC endpoint for its chain id: checks the endpoint, never the key. */
  test: ICredentialTestRequest = {
    request: {
      baseURL: "={{$credentials.rpcUrl}}",
      url: "",
      method: "POST",
      body: { jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] },
      json: true,
    },
  };
  properties: INodeProperties[] = [
    {
      displayName: "Private Key",
      name: "privateKey",
      type: "string",
      typeOptions: { password: true },
      default: "",
      required: true,
      placeholder: "0x…",
      description:
        "Private key of a dedicated wallet on Base Mainnet that pays gas and, for clients, the job budget. Never use a wallet that holds more than the workflow needs.",
    },
    {
      displayName: "RPC URL",
      name: "rpcUrl",
      type: "string",
      default: "https://mainnet.base.org",
      description: "A Base Mainnet JSON-RPC endpoint",
    },
  ];
}
