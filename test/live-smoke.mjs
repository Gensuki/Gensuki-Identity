import { GensukiIdentityClient } from "../dist/index.js";

const baseUrl = process.env.API_BASE_URL || "https://app.gensuki.xyz";
const baseRpcUrl = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const testNode = process.env.TEST_NODE || "zeno.base";
const testAddress =
  process.env.TEST_ADDRESS || "0x000000000000000000000000000000000000dEaD";

const client = new GensukiIdentityClient({
  baseUrl,
  apiKey: process.env.GENSUKI_API_KEY || undefined,
  rpcs: { BASE: baseRpcUrl },
});

console.log(`Testing @gensuki/identity-sdk against API=${baseUrl} RPC=${baseRpcUrl}\n`);

console.log("1) resolveDomain:");
console.log(await client.resolveDomain(testNode, { chain: "BASE", includeMetadata: true }));

console.log("\n2) getOwnedDomains:");
console.log(await client.getOwnedDomains(testAddress, { chain: "BASE" }));

console.log("\n3) resolveAddress:");
console.log(await client.resolveAddress(testNode, { chain: "BASE" }));

console.log("\n4) getAttestationStatus:");
console.log(await client.getAttestationStatus(testNode, { chain: "BASE" }));

console.log("\n5) getRootDomains (BYO-RPC):");
console.log(await client.getRootDomains("BASE"));

console.log("\n6) getDomainLengthLimits (BYO-RPC):");
console.log(await client.getDomainLengthLimits("BASE"));

console.log("\n7) quoteRegistration (BYO-RPC, read-only):");
console.log(
  await client.quoteRegistration({
    nodes: ["sdk.base"],
    chain: "BASE",
    buyerAddress: testAddress,
  })
);
