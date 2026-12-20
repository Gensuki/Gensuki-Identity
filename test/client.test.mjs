import test from "node:test";
import assert from "node:assert/strict";
import { getAddress } from "viem";
import {
  GensukiApiError,
  GensukiIdentityClient,
  IDENTITY_CHAINS,
} from "../dist/index.js";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const BUYER = "0x11d3915c21f2c4c3e803e4acff99f00f638c8cbb";
const OTHER_OWNER = "0x2222222222222222222222222222222222222222";

function createMockFetch(handler) {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const res = await handler(new URL(String(url)), init);
    return new Response(
      typeof res.body === "string" ? res.body : JSON.stringify(res.body),
      {
        status: res.status ?? 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  };
  return { calls, mockFetch };
}

function createMockPublicClient({
  existsMap = {},
  blacklistMap = {},
  ownerMap = {},
  freeCount = 0n,
  priceByCount = (nodes) => BigInt(nodes.length) * 1000n,
} = {}) {
  const simulated = [];
  const waitedHashes = [];

  const publicClient = {
    async multicall({ contracts }) {
      return contracts.map((c) => {
        if (c.functionName === "isDomainExist") {
          return { status: "success", result: Boolean(existsMap[c.args[0]]) };
        }
        if (c.functionName === "isBlacklisted") {
          return { status: "success", result: Boolean(blacklistMap[c.args[0]]) };
        }
        if (c.functionName === "getFreeDomainsCount") {
          return { status: "success", result: freeCount };
        }
        return { status: "failure", error: new Error(`Unexpected multicall: ${c.functionName}`) };
      });
    },
    async readContract({ functionName, args }) {
      if (functionName === "getPrice") {
        return priceByCount(args[0]);
      }
      if (functionName === "getDomainOwner") {
        return ownerMap[args[0]] ?? ZERO_ADDRESS;
      }
      if (functionName === "getFreeDomainsCount") {
        return freeCount;
      }
      throw new Error(`Unexpected readContract: ${functionName}`);
    },
    async simulateContract(req) {
      simulated.push(req);
      return { request: req };
    },
    async waitForTransactionReceipt({ hash }) {
      waitedHashes.push(hash);
      return { transactionHash: hash, status: "success" };
    },
  };

  return { publicClient, simulated, waitedHashes };
}

function createMockWalletClient({
  address = BUYER,
  chainId = IDENTITY_CHAINS.BASE.chainId,
} = {}) {
  const written = [];
  let txCounter = 0;

  const walletClient = {
    account: { address },
    async getChainId() {
      return chainId;
    },
    async writeContract(request) {
      txCounter += 1;
      written.push(request);
      return `0x${String(txCounter).padStart(64, "0")}`;
    },
  };

  return { walletClient, written };
}

test("resolveDomain sends expected query params, optional x-api-key, and strips leading @", async () => {
  const { calls, mockFetch } = createMockFetch(() => ({
    status: 200,
    body: { chain: "BASE", node: "zeno.base", exists: true, owner: BUYER },
  }));

  const client = new GensukiIdentityClient({
    baseUrl: "https://example.test/",
    apiKey: "test-key",
    fetch: mockFetch,
  });

  const res = await client.resolveDomain("@Zeno.Base", {
    chain: "BASE",
    includeMetadata: true,
  });

  assert.equal(res.node, "zeno.base");
  assert.equal(calls.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, "/api/identity/resolve-domain");
  assert.equal(url.searchParams.get("node"), "zeno.base");
  assert.equal(url.searchParams.get("chain"), "BASE");
  assert.equal(url.searchParams.get("includeMetadata"), "1");
  assert.equal(calls[0].init.headers["x-api-key"], "test-key");
});

test("resolveDomain returns 404 body without throwing", async () => {
  const { mockFetch } = createMockFetch(() => ({
    status: 404,
    body: { chain: "BASE", node: "missing.base", exists: false },
  }));

  const client = new GensukiIdentityClient({ fetch: mockFetch });
  const res = await client.resolveDomain("missing.base", { chain: "BASE" });
  assert.equal(res.exists, false);
});

test("getOwnedDomains normalizes address, passes optional chain, and rejects invalid addresses", async () => {
  const { calls, mockFetch } = createMockFetch(() => ({
    status: 200,
    body: { address: BUYER, count: 1, identities: [] },
  }));

  const client = new GensukiIdentityClient({ fetch: mockFetch });
  await client.getOwnedDomains(getAddress(BUYER), { chain: "POLYGON" });

  const url = new URL(calls[0].url);
  assert.equal(url.searchParams.get("address"), BUYER.toLowerCase());
  assert.equal(url.searchParams.get("chain"), "POLYGON");

  await assert.rejects(
    () => client.getOwnedDomains("not-an-address"),
    /Invalid EVM wallet address/
  );
});

test("resolveAddress calls lightweight endpoint", async () => {
  const { calls, mockFetch } = createMockFetch(() => ({
    status: 200,
    body: {
      chain: "BASE",
      node: "zeno.base",
      exists: true,
      isBlacklisted: false,
      owner: BUYER,
      resolvedAddress: BUYER,
      resolverContract: IDENTITY_CHAINS.BASE.contracts.AddressResolver,
    },
  }));

  const client = new GensukiIdentityClient({ fetch: mockFetch });
  const res = await client.resolveAddress("zeno.base", { chain: "BASE" });
  assert.equal(res.resolvedAddress, BUYER);
  assert.equal(new URL(calls[0].url).pathname, "/api/identity/resolve-address");
});

test("getAttestationStatus returns badge data and throws GensukiApiError on 429/500", async () => {
  const { calls, mockFetch } = createMockFetch((url) => {
    if (url.searchParams.get("node") === "limited.base") {
      return { status: 429, body: { error: "Rate limit exceeded" } };
    }
    return {
      status: 200,
      body: {
        chain: "BASE",
        node: "zeno.base",
        exists: true,
        isVerified: true,
        attestationStatus: "verified",
      },
    };
  });

  const client = new GensukiIdentityClient({ fetch: mockFetch });
  const ok = await client.getAttestationStatus("zeno.base", { chain: "BASE" });
  assert.equal(ok.isVerified, true);
  assert.equal(new URL(calls[0].url).pathname, "/api/identity/attestation-status");

  await assert.rejects(
    () => client.getAttestationStatus("limited.base", { chain: "BASE" }),
    (err) => err instanceof GensukiApiError && err.status === 429
  );
});

test("getPublicClient throws a clear error when RPC is missing for chain", () => {
  const client = new GensukiIdentityClient();
  assert.throws(
    () => client.getPublicClient("ETH"),
    /No RPC URL or PublicClient configured for ETH/
  );
});

test("quoteRegistration classifies available, unavailable, blacklisted, and free/paid slots", async () => {
  const { publicClient } = createMockPublicClient({
    existsMap: { "taken.base": true },
    blacklistMap: { badword: true },
    freeCount: 1n,
    priceByCount: (nodes) => BigInt(nodes.length) * 500n,
  });

  const client = new GensukiIdentityClient({
    publicClients: { BASE: publicClient },
  });

  const quote = await client.quoteRegistration({
    nodes: ["freeone.base", "paidone.base", "taken.base", "badword.base", "freeone.base"],
    chain: "BASE",
    buyerAddress: BUYER,
  });

  assert.deepEqual(quote.available, ["freeone.base", "paidone.base"]);
  assert.deepEqual(quote.unavailable, ["taken.base"]);
  assert.deepEqual(quote.blacklisted, ["badword.base"]);
  assert.equal(quote.freeSlotsAvailable, 1);
  assert.deepEqual(quote.freeNodes, ["freeone.base"]);
  assert.deepEqual(quote.paidNodes, ["paidone.base"]);
  assert.equal(quote.totalPriceWei, 1000n);
  assert.equal(quote.payableWei, 500n);
});

test("registerDomain splits free and paid batches, simulates first, and waits for receipts", async () => {
  const { publicClient, simulated, waitedHashes } = createMockPublicClient({
    freeCount: 1n,
    ownerMap: { "ref.base": OTHER_OWNER },
    priceByCount: (nodes) => BigInt(nodes.length) * 2500n,
  });
  const { walletClient, written } = createMockWalletClient();

  const client = new GensukiIdentityClient({
    publicClients: { BASE: publicClient },
    walletClient,
  });

  const result = await client.registerDomain({
    nodes: ["alpha.base", "beta.base"],
    chain: "BASE",
    referrerNode: "ref.base",
    waitForReceipt: true,
  });

  assert.equal(result.transactions.length, 2);
  assert.equal(result.transactions[0].kind, "free");
  assert.deepEqual(result.transactions[0].nodes, ["alpha.base"]);
  assert.equal(result.transactions[0].paidWei, 0n);

  assert.equal(result.transactions[1].kind, "paid");
  assert.deepEqual(result.transactions[1].nodes, ["beta.base"]);
  assert.equal(result.transactions[1].paidWei, 2500n);
  assert.equal(result.totalPaidWei, 2500n);

  assert.equal(simulated.length, 2);
  assert.equal(written.length, 2);
  assert.equal(waitedHashes.length, 2);
  assert.equal(simulated[0].args[2], "");
  assert.equal(simulated[0].value, 0n);
  assert.equal(simulated[1].args[2], "ref.base");
  assert.equal(simulated[1].value, 2500n);
});

test("registerDomain enforces safety guards (self-referral, missing referrer, blacklisted, taken, chain mismatch)", async () => {
  const { publicClient } = createMockPublicClient({
    existsMap: { "taken.base": true },
    blacklistMap: { blocked: true },
    ownerMap: { "own.base": BUYER },
  });
  const { walletClient } = createMockWalletClient();

  const client = new GensukiIdentityClient({
    publicClients: { BASE: publicClient },
    walletClient,
  });

  await assert.rejects(
    () =>
      client.registerDomain({
        nodes: ["fresh.base"],
        chain: "BASE",
        referrerNode: "own.base",
      }),
    /Self-referral is not allowed/
  );

  await assert.rejects(
    () =>
      client.registerDomain({
        nodes: ["fresh.base"],
        chain: "BASE",
        referrerNode: "ghost.base",
      }),
    /does not exist/
  );

  await assert.rejects(
    () => client.registerDomain({ nodes: ["blocked.base"], chain: "BASE" }),
    /blacklisted/
  );

  await assert.rejects(
    () => client.registerDomain({ nodes: ["taken.base"], chain: "BASE" }),
    /already registered/
  );

  const { walletClient: wrongChainWallet } = createMockWalletClient({ chainId: 1 });
  await assert.rejects(
    () =>
      client.registerDomain({
        nodes: ["fresh.base"],
        chain: "BASE",
        walletClient: wrongChainWallet,
      }),
    /requires chainId 8453/
  );
});

test("constructor enforces https:// (allows localhost http://) and valid timeoutMs range", () => {
  assert.throws(
    () => new GensukiIdentityClient({ baseUrl: "http://evil.example.com" }),
    /must use https:\/\//
  );
  assert.doesNotThrow(
    () => new GensukiIdentityClient({ baseUrl: "http://localhost:3000" })
  );
  assert.doesNotThrow(
    () => new GensukiIdentityClient({ baseUrl: "http://127.0.0.1:3000" })
  );
  assert.throws(
    () => new GensukiIdentityClient({ timeoutMs: 0 }),
    /timeoutMs must be a finite number/
  );
  assert.throws(
    () => new GensukiIdentityClient({ timeoutMs: Number.NaN }),
    /timeoutMs must be a finite number/
  );
});

test("getPublicClient rejects insecure remote http:// RPC URLs", () => {
  const client = new GensukiIdentityClient({
    rpcs: { BASE: "http://rpc.unencrypted.example.com" },
  });
  assert.throws(() => client.getPublicClient("BASE"), /must use https:\/\//);
});

test("HTML 404 responses throw GensukiApiError instead of returning invalid domain objects", async () => {
  const { mockFetch } = createMockFetch(() => ({
    status: 404,
    body: "<html><body>Not Found</body></html>",
  }));

  const client = new GensukiIdentityClient({ fetch: mockFetch });
  await assert.rejects(
    () => client.resolveDomain("zeno.base", { chain: "BASE" }),
    (err) => err instanceof GensukiApiError && err.status === 404
  );
});

test("quoteRegistration fails closed on RPC multicall error and enforces batch & DNS-label limits", async () => {
  const failingClient = {
    async multicall({ contracts }) {
      return contracts.map(() => ({ status: "failure", error: new Error("RPC down") }));
    },
  };
  const client = new GensukiIdentityClient({
    publicClients: { BASE: failingClient },
  });

  await assert.rejects(
    () => client.quoteRegistration({ nodes: ["alice.base"], chain: "BASE" }),
    /RPC error checking availability/
  );

  await assert.rejects(
    () => client.quoteRegistration({ nodes: ["-bad.base"], chain: "BASE" }),
    /Invalid domain node/
  );

  const tooMany = Array.from({ length: 51 }, (_, i) => `name${i}.base`);
  await assert.rejects(
    () => client.quoteRegistration({ nodes: tooMany, chain: "BASE" }),
    /Maximum allowed is 50/
  );
});

test("registerDomain enforces maxValueWei, rejects reverted receipts, and waits for batch 1 before batch 2", async () => {
  const { publicClient, waitedHashes } = createMockPublicClient({
    freeCount: 1n,
    priceByCount: (nodes) => BigInt(nodes.length) * 5000n,
  });
  const { walletClient } = createMockWalletClient();

  const client = new GensukiIdentityClient({
    publicClients: { BASE: publicClient },
    walletClient,
  });

  await assert.rejects(
    () =>
      client.registerDomain({
        nodes: ["alpha.base", "beta.base"],
        chain: "BASE",
        maxValueWei: 4999n,
      }),
    /exceeds maxValueWei/
  );

  // Even with waitForReceipt: false, batch 1 must be confirmed before simulating batch 2
  const res = await client.registerDomain({
    nodes: ["alpha.base", "beta.base"],
    chain: "BASE",
    waitForReceipt: false,
  });
  assert.equal(res.transactions.length, 2);
  assert.equal(waitedHashes.length, 1);

  // Reverted receipt must throw
  const revertingPublicClient = {
    ...publicClient,
    async waitForTransactionReceipt({ hash }) {
      return { transactionHash: hash, status: "reverted" };
    },
  };
  const revertClient = new GensukiIdentityClient({
    publicClients: { BASE: revertingPublicClient },
    walletClient,
  });
  await assert.rejects(
    () => revertClient.registerDomain({ nodes: ["alpha.base"], chain: "BASE" }),
    /reverted on BASE/
  );
});
