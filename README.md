# @gensuki/identity-sdk

Lightweight TypeScript SDK for **Gensuki Identity** across **Base**, **Polygon**, and **Ethereum**:

- Forward & reverse domain resolution (`GET /api/identity/resolve-domain`)
- Lightweight address resolution (`GET /api/identity/resolve-address`)
- Public verified attestation checks (`GET /api/identity/attestation-status`)
- Direct on-chain quotes & domain registration (`XDomainRegistry.registerDomain`) using **your own RPC URLs** and signer (`viem`)

## Installation

```bash
npm install @gensuki/identity-sdk viem
```

## Quick Start (API + Bring-Your-Own-RPC)

```ts
import { GensukiIdentityClient } from "@gensuki/identity-sdk";

const gensuki = new GensukiIdentityClient({
  baseUrl: "https://app.gensuki.xyz", // default
  apiKey: process.env.GENSUKI_API_KEY, // optional — raises API limit from 100 to 150+ req/min
  rpcs: {
    BASE: "https://base-mainnet.g.alchemy.com/v2/YOUR_KEY",
    ETH: "https://eth-mainnet.g.alchemy.com/v2/YOUR_KEY",
    POLYGON: "https://polygon-mainnet.g.alchemy.com/v2/YOUR_KEY",
  },
});

// 1. Resolve domain + Irys profile & AI agent skills
const identity = await gensuki.resolveDomain("zeno.base", {
  chain: "BASE",
  includeMetadata: true,
});

// 2. Reverse lookup: all owned domains for a wallet
const owned = await gensuki.getOwnedDomains("0x11d3915c21f2c4c3e803e4acff99f00f638c8cbb");

// 3. Lightweight address lookup
const resolved = await gensuki.resolveAddress("zeno.base", { chain: "BASE" });

// 4. Public verified attestation check (matched to live on-chain owner)
const attestation = await gensuki.getAttestationStatus("zeno.base", { chain: "BASE" });
console.log(attestation.isVerified, attestation.attestation);
```

## On-Chain Domain Registration (Node.js / AI Agent)

```ts
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { GensukiIdentityClient } from "@gensuki/identity-sdk";

const rpcUrl = process.env.BASE_RPC_URL!;
const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
const walletClient = createWalletClient({
  account,
  chain: base,
  transport: http(rpcUrl),
});

const gensuki = new GensukiIdentityClient({
  rpcs: { BASE: rpcUrl },
  walletClient,
});

// Quote first (availability, blacklist, free-mint allowance, exact wei)
const quote = await gensuki.quoteRegistration({
  nodes: ["myagent.base"],
  chain: "BASE",
  buyerAddress: account.address,
});
console.log(quote);

// Simulate & register on-chain (automatically splits free vs paid batches)
const result = await gensuki.registerDomain({
  nodes: ["myagent.base"],
  chain: "BASE",
  referrerNode: "", // optional valid referrer domain (self-referral blocked)
  maxValueWei: quote.payableWei, // recommended spending cap for automated signers
  waitForReceipt: true,
});

console.log(result.transactions, result.totalPaidWei);
```

## Browser Usage (`wagmi` / MetaMask)

Pass the user's connected `walletClient` directly to `registerDomain()`:

```ts
const result = await gensuki.registerDomain({
  nodes: ["alice.base"],
  chain: "BASE",
  walletClient: wagmiWalletClient,
});
```

## Contract Addresses

| Chain | Chain ID | `XDomainRegistry` | `DomainStorage` | `AddressResolver` | `Blacklist` |
|---|---|---|---|---|---|
| **Base** | `8453` | `0xC80B9C6363af45451ed8ECD7FcB552aF3a521136` | `0x105ea59097695FF14051A2e0853c499907bc47CE` | `0xD8CcB10b69D6a1A9C86f5C95A7dFb84c26A8f71c` | `0x4249Ee77A30E2b117212AdBa01be8c58556357c2` |
| **Polygon** | `137` | `0x7aB8255aD9cA14A5B00141c792f680d82AAd032A` | `0xb81b78574e53a65DBf4b9cEAcdDef72747466945` | `0x11C01c9D8f76893DE1858ad2D920A5E6f39e570D` | `0x70b8F72108401641EC658c8660ea1cFb03Eb4e6E` |
| **Ethereum** | `1` | `0xD30057c712d13B901b488f494F97A48caa1CD1Fc` | `0x53ECa020BC31034686aCe865Af12a056283D6e55` | `0xc31edD14C387199F0704f117e2246Ee78933E051` | `0xc6E0034bD05240C727caD170ABEc50eB268232b8` |

## Documentation

- Interactive API Docs: https://app.gensuki.xyz/identity/docs
- Installable AI Agent Skill: https://app.gensuki.xyz/api/identity/skill.md

## License

MIT
