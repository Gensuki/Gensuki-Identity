import {
  createPublicClient,
  http,
  isAddress,
  zeroAddress,
  type Address,
  type PublicClient,
  type WalletClient,
} from "viem";
import {
  BLACKLIST_ABI,
  DOMAIN_STORAGE_ABI,
  XDOMAIN_REGISTRY_ABI,
} from "./abis.js";
import {
  DEFAULT_API_BASE_URL,
  IDENTITY_CHAINS,
  isSupportedIdentityChain,
} from "./constants.js";
import {
  GensukiApiError,
  type AttestationStatusResponse,
  type GensukiIdentityClientConfig,
  type IdentityChainKey,
  type OwnedDomainsResponse,
  type RegisterDomainBatchResult,
  type RegisterDomainParams,
  type RegisterDomainResult,
  type RegistrationQuote,
  type ResolveAddressResponse,
  type ResolveDomainResponse,
} from "./types.js";

const DOMAIN_NODE_RE =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)\.(?:[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)$/;
const MAX_BATCH_NODES = 50;
const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 120_000;

function validateEndpointUrl(rawUrl: string, label: string): string {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${label} "${rawUrl}". Expected a valid HTTPS URL.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label} must not contain embedded credentials.`);
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === "localhost" || host === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopback)) {
    throw new Error(
      `${label} must use https:// (http:// is allowed only for localhost / 127.0.0.1).`
    );
  }
  return trimmed.replace(/\/+$/, "");
}

function normalizeNode(node: string): string {
  const cleaned = node.trim().replace(/^@+/, "").toLowerCase();
  if (!DOMAIN_NODE_RE.test(cleaned)) {
    throw new Error(
      `Invalid domain node "${node}". Expected DNS-style lowercase format like "zeno.base" (no leading/trailing hyphens, max 64 chars per label).`
    );
  }
  return cleaned;
}

function assertChain(chain: IdentityChainKey): IdentityChainKey {
  if (!isSupportedIdentityChain(chain)) {
    throw new Error(`Unsupported chain "${String(chain)}". Expected ETH, BASE, or POLYGON.`);
  }
  return chain;
}

export class GensukiIdentityClient {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly timeoutMs: number;
  private readonly rpcs: Partial<Record<IdentityChainKey, string>>;
  private readonly publicClientCache: Partial<Record<IdentityChainKey, PublicClient>>;
  private readonly defaultWalletClient?: WalletClient;
  private readonly walletClients: Partial<Record<IdentityChainKey, WalletClient>>;

  constructor(config: GensukiIdentityClientConfig = {}) {
    this.baseUrl = validateEndpointUrl(config.baseUrl || DEFAULT_API_BASE_URL, "baseUrl");
    this.apiKey = config.apiKey?.trim() || undefined;
    this.fetchImpl = config.fetch || globalThis.fetch;
    const rawTimeout = config.timeoutMs ?? 10_000;
    if (
      typeof rawTimeout !== "number" ||
      !Number.isFinite(rawTimeout) ||
      rawTimeout < MIN_TIMEOUT_MS ||
      rawTimeout > MAX_TIMEOUT_MS
    ) {
      throw new RangeError(
        `timeoutMs must be a finite number between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}.`
      );
    }
    this.timeoutMs = rawTimeout;
    this.rpcs = { ...(config.rpcs || {}) };
    this.publicClientCache = { ...(config.publicClients || {}) };
    this.defaultWalletClient = config.walletClient;
    this.walletClients = { ...(config.walletClients || {}) };
  }

  private async requestJson<T>(
    path: string,
    params: Record<string, string | undefined>,
    options?: { allow404?: boolean }
  ): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") {
        url.searchParams.set(key, value);
      }
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (this.apiKey) {
      headers["x-api-key"] = this.apiKey;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await this.fetchImpl(url.toString(), {
        method: "GET",
        headers,
        signal: controller.signal,
      });

      const text = await res.text();
      let body: unknown = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = text;
      }

      const isDomainNotFoundJson =
        options?.allow404 &&
        res.status === 404 &&
        typeof body === "object" &&
        body !== null &&
        (body as { exists?: unknown }).exists === false;

      if (res.ok || isDomainNotFoundJson) {
        return body as T;
      }

      const message =
        typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof (body as { error?: unknown }).error === "string"
          ? (body as { error: string }).error
          : `Request failed with HTTP ${res.status}`;

      throw new GensukiApiError(message, res.status, url.toString(), body);
    } finally {
      clearTimeout(timer);
    }
  }

  /* -------------------------------------------------------------------------- */
  /*                              PUBLIC HTTP API                               */
  /* -------------------------------------------------------------------------- */

  /**
   * Forward lookup: `GET /api/identity/resolve-domain?node=...&chain=...`
   */
  async resolveDomain(
    node: string,
    options: { chain?: IdentityChainKey; includeMetadata?: boolean } = {}
  ): Promise<ResolveDomainResponse> {
    const chain = assertChain(options.chain || "BASE");
    const cleanNode = normalizeNode(node);

    return this.requestJson<ResolveDomainResponse>(
      "/api/identity/resolve-domain",
      {
        node: cleanNode,
        chain,
        includeMetadata: options.includeMetadata ? "1" : undefined,
      },
      { allow404: true }
    );
  }

  /**
   * Reverse lookup: `GET /api/identity/resolve-domain?address=0x...`
   */
  async getOwnedDomains(
    address: Address | string,
    options: { chain?: IdentityChainKey } = {}
  ): Promise<OwnedDomainsResponse> {
    if (!isAddress(address)) {
      throw new Error(`Invalid EVM wallet address "${address}".`);
    }
    const chain = options.chain ? assertChain(options.chain) : undefined;

    return this.requestJson<OwnedDomainsResponse>("/api/identity/resolve-domain", {
      address: address.toLowerCase(),
      chain,
    });
  }

  /**
   * Lightweight forward lookup: `GET /api/identity/resolve-address?node=...&chain=...`
   */
  async resolveAddress(
    node: string,
    options: { chain?: IdentityChainKey } = {}
  ): Promise<ResolveAddressResponse> {
    const chain = assertChain(options.chain || "BASE");
    const cleanNode = normalizeNode(node);

    return this.requestJson<ResolveAddressResponse>(
      "/api/identity/resolve-address",
      {
        node: cleanNode,
        chain,
      },
      { allow404: true }
    );
  }

  /**
   * Public verified attestation check: `GET /api/identity/attestation-status?node=...&chain=...`
   */
  async getAttestationStatus(
    node: string,
    options: { chain?: IdentityChainKey } = {}
  ): Promise<AttestationStatusResponse> {
    const chain = assertChain(options.chain || "BASE");
    const cleanNode = normalizeNode(node);

    return this.requestJson<AttestationStatusResponse>(
      "/api/identity/attestation-status",
      {
        node: cleanNode,
        chain,
      },
      { allow404: true }
    );
  }

  /* -------------------------------------------------------------------------- */
  /*                       BRING-YOUR-OWN-RPC ON-CHAIN                          */
  /* -------------------------------------------------------------------------- */

  /**
   * Returns a cached viem `PublicClient` backed by the developer's own RPC URL or client.
   */
  getPublicClient(chain: IdentityChainKey): PublicClient {
    const validChain = assertChain(chain);
    const cached = this.publicClientCache[validChain];
    if (cached) return cached;

    const rpcUrl = this.rpcs[validChain]?.trim();
    if (!rpcUrl) {
      throw new Error(
        `No RPC URL or PublicClient configured for ${validChain}. Pass rpcs.${validChain} or publicClients.${validChain} to GensukiIdentityClient.`
      );
    }
    const safeRpcUrl = validateEndpointUrl(rpcUrl, `rpcs.${validChain}`);

    const cfg = IDENTITY_CHAINS[validChain];
    const client = createPublicClient({
      chain: cfg.chain,
      batch: { multicall: true },
      transport: http(safeRpcUrl),
    });

    this.publicClientCache[validChain] = client;
    return client;
  }

  /**
   * Reads all available root domain TLDs from `DomainStorage.getAllRootDomains()`.
   */
  async getRootDomains(chain: IdentityChainKey = "BASE"): Promise<string[]> {
    const validChain = assertChain(chain);
    const cfg = IDENTITY_CHAINS[validChain];
    const client = this.getPublicClient(validChain);

    const roots = await client.readContract({
      address: cfg.contracts.DomainStorage,
      abi: DOMAIN_STORAGE_ABI,
      functionName: "getAllRootDomains",
    });

    return [...roots];
  }

  /**
   * Reads minimum and maximum allowed domain label lengths from `DomainStorage`.
   */
  async getDomainLengthLimits(
    chain: IdentityChainKey = "BASE"
  ): Promise<{ minLength: number; maxLength: number }> {
    const validChain = assertChain(chain);
    const cfg = IDENTITY_CHAINS[validChain];
    const client = this.getPublicClient(validChain);

    const [minRes, maxRes] = await client.multicall({
      contracts: [
        {
          address: cfg.contracts.DomainStorage,
          abi: DOMAIN_STORAGE_ABI,
          functionName: "minDomainLength",
        },
        {
          address: cfg.contracts.DomainStorage,
          abi: DOMAIN_STORAGE_ABI,
          functionName: "maxDomainLength",
        },
      ],
      allowFailure: true,
    });

    return {
      minLength: minRes.status === "success" ? Number(minRes.result) : 1,
      maxLength: maxRes.status === "success" ? Number(maxRes.result) : 64,
    };
  }

  /**
   * Reads remaining free domain mint slots for a wallet from `DomainStorage.getFreeDomainsCount(address)`.
   */
  async getFreeDomainsCount(
    walletAddress: Address | string,
    chain: IdentityChainKey = "BASE"
  ): Promise<number> {
    if (!isAddress(walletAddress)) {
      throw new Error(`Invalid EVM wallet address "${walletAddress}".`);
    }
    const validChain = assertChain(chain);
    const cfg = IDENTITY_CHAINS[validChain];
    const client = this.getPublicClient(validChain);

    const raw = await client.readContract({
      address: cfg.contracts.DomainStorage,
      abi: DOMAIN_STORAGE_ABI,
      functionName: "getFreeDomainsCount",
      args: [walletAddress],
    });

    return Math.max(0, Number(raw));
  }

  /**
   * Quotes availability, blacklist status, free slots, and exact payable wei directly on-chain.
   */
  async quoteRegistration(params: {
    nodes: string[];
    chain?: IdentityChainKey;
    buyerAddress?: Address;
  }): Promise<RegistrationQuote> {
    const chain = assertChain(params.chain || "BASE");
    const cfg = IDENTITY_CHAINS[chain];
    const client = this.getPublicClient(chain);

    const uniqueNodes = Array.from(new Set(params.nodes.map(normalizeNode)));
    if (uniqueNodes.length === 0) {
      throw new Error("Provide at least one domain node to quote.");
    }
    if (uniqueNodes.length > MAX_BATCH_NODES) {
      throw new Error(
        `Too many domains in one batch (${uniqueNodes.length}). Maximum allowed is ${MAX_BATCH_NODES}.`
      );
    }

    if (params.buyerAddress && !isAddress(params.buyerAddress)) {
      throw new Error(`Invalid buyerAddress "${params.buyerAddress}".`);
    }

    const checks = uniqueNodes.flatMap((node) => {
      const nodeBase = node.split(".")[0] || node;
      return [
        {
          address: cfg.contracts.DomainStorage,
          abi: DOMAIN_STORAGE_ABI,
          functionName: "isDomainExist" as const,
          args: [node] as const,
        },
        {
          address: cfg.contracts.Blacklist,
          abi: BLACKLIST_ABI,
          functionName: "isBlacklisted" as const,
          args: [nodeBase] as const,
        },
      ];
    });

    const freeCheck = params.buyerAddress
      ? [
          {
            address: cfg.contracts.DomainStorage,
            abi: DOMAIN_STORAGE_ABI,
            functionName: "getFreeDomainsCount" as const,
            args: [params.buyerAddress] as const,
          },
        ]
      : [];

    const results = await client.multicall({
      contracts: [...checks, ...freeCheck],
      allowFailure: true,
    });

    const available: string[] = [];
    const unavailable: string[] = [];
    const blacklisted: string[] = [];

    for (let i = 0; i < uniqueNodes.length; i++) {
      const node = uniqueNodes[i];
      const existRes = results[i * 2];
      const blRes = results[i * 2 + 1];

      if (!existRes || existRes.status !== "success") {
        throw new Error(`RPC error checking availability for "${node}". Please retry.`);
      }
      if (!blRes || blRes.status !== "success") {
        throw new Error(`RPC error checking blacklist status for "${node}". Please retry.`);
      }

      const exists = Boolean(existRes.result);
      const isBlacklisted = Boolean(blRes.result);

      if (isBlacklisted) {
        blacklisted.push(node);
      } else if (exists) {
        unavailable.push(node);
      } else {
        available.push(node);
      }
    }

    const freeRes = params.buyerAddress ? results[uniqueNodes.length * 2] : undefined;
    if (params.buyerAddress && (!freeRes || freeRes.status !== "success")) {
      throw new Error("RPC error reading free domain allowance. Please retry.");
    }
    const freeSlotsAvailable =
      freeRes?.status === "success" ? Math.max(0, Number(freeRes.result)) : 0;

    const freeNodes = available.slice(0, freeSlotsAvailable);
    const paidNodes = available.slice(freeSlotsAvailable);

    const [totalPriceWei, payableWei] = await Promise.all([
      available.length > 0
        ? client.readContract({
            address: cfg.contracts.DomainStorage,
            abi: DOMAIN_STORAGE_ABI,
            functionName: "getPrice",
            args: [available],
          })
        : Promise.resolve(0n),
      paidNodes.length > 0
        ? client.readContract({
            address: cfg.contracts.DomainStorage,
            abi: DOMAIN_STORAGE_ABI,
            functionName: "getPrice",
            args: [paidNodes],
          })
        : Promise.resolve(0n),
    ]);

    return {
      chain,
      nodes: uniqueNodes,
      available,
      unavailable,
      blacklisted,
      freeSlotsAvailable,
      freeNodes,
      paidNodes,
      totalPriceWei,
      payableWei,
    };
  }

  /**
   * Registers one or more domains directly on `XDomainRegistry` using the developer's RPC and `WalletClient`.
   * Automatically splits free and paid batches so wallets with free-mint allowances send `0` value for free slots.
   */
  async registerDomain(params: RegisterDomainParams): Promise<RegisterDomainResult> {
    const chain = assertChain(params.chain || "BASE");
    const cfg = IDENTITY_CHAINS[chain];
    const publicClient = this.getPublicClient(chain);
    const walletClient =
      params.walletClient || this.walletClients[chain] || this.defaultWalletClient;

    if (!walletClient) {
      throw new Error(
        `No WalletClient provided for ${chain}. Pass walletClient to registerDomain() or the GensukiIdentityClient constructor.`
      );
    }

    const account = walletClient.account;
    if (!account) {
      throw new Error(
        "The provided WalletClient has no active account. Pass a WalletClient created with an account (e.g. privateKeyToAccount or browser wallet)."
      );
    }

    const connectedChainId = await walletClient.getChainId();
    if (connectedChainId !== cfg.chainId) {
      throw new Error(
        `WalletClient is on chainId ${connectedChainId}, but ${chain} requires chainId ${cfg.chainId}.`
      );
    }

    const resolverAddress = params.resolverAddress || cfg.contracts.AddressResolver;
    if (!isAddress(resolverAddress) || resolverAddress.toLowerCase() === zeroAddress) {
      throw new Error(`Invalid resolverAddress "${resolverAddress}".`);
    }

    const cleanReferrer = params.referrerNode?.trim()
      ? normalizeNode(params.referrerNode)
      : "";

    if (cleanReferrer) {
      const refOwner = await publicClient.readContract({
        address: cfg.contracts.DomainStorage,
        abi: DOMAIN_STORAGE_ABI,
        functionName: "getDomainOwner",
        args: [cleanReferrer],
      });
      if (!refOwner || refOwner.toLowerCase() === zeroAddress) {
        throw new Error(`Referrer domain "${cleanReferrer}" does not exist on ${chain}.`);
      }
      if (refOwner.toLowerCase() === account.address.toLowerCase()) {
        throw new Error("Self-referral is not allowed: you cannot use your own domain as referrer.");
      }
    }

    const quote = await this.quoteRegistration({
      nodes: params.nodes,
      chain,
      buyerAddress: account.address,
    });

    if (params.maxValueWei !== undefined && params.maxValueWei < 0n) {
      throw new RangeError("maxValueWei cannot be negative.");
    }

    if (quote.blacklisted.length > 0) {
      throw new Error(`Cannot register blacklisted domain(s): ${quote.blacklisted.join(", ")}`);
    }
    if (quote.unavailable.length > 0) {
      throw new Error(`Domain(s) already registered: ${quote.unavailable.join(", ")}`);
    }
    if (params.maxValueWei !== undefined && quote.payableWei > params.maxValueWei) {
      throw new Error(
        `Quoted price (${quote.payableWei.toString()} wei) exceeds maxValueWei (${params.maxValueWei.toString()} wei).`
      );
    }

    const batches: Array<{ kind: "free" | "paid"; nodes: string[]; value: bigint; refNode: string }> = [];
    if (quote.freeNodes.length > 0) {
      batches.push({ kind: "free", nodes: quote.freeNodes, value: 0n, refNode: "" });
    }
    if (quote.paidNodes.length > 0) {
      batches.push({
        kind: "paid",
        nodes: quote.paidNodes,
        value: quote.payableWei,
        refNode: cleanReferrer,
      });
    }

    const waitForReceipt = params.waitForReceipt ?? true;
    const transactions: RegisterDomainBatchResult[] = [];
    let totalPaidWei = 0n;

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      const { request } = await publicClient.simulateContract({
        account,
        address: cfg.contracts.XDomainRegistry,
        abi: XDOMAIN_REGISTRY_ABI,
        functionName: "registerDomain",
        args: [batch.nodes, resolverAddress, batch.refNode],
        value: batch.value,
      });

      const txHash = await walletClient.writeContract(request);
      totalPaidWei += batch.value;

      // Always confirm batch 1 before simulating batch 2 when splitting free + paid slots.
      const mustWait = waitForReceipt || i < batches.length - 1;
      const receipt = mustWait
        ? await publicClient.waitForTransactionReceipt({ hash: txHash })
        : undefined;

      if (receipt && receipt.status !== "success") {
        throw new Error(
          `Transaction ${txHash} reverted on ${chain} (${batch.kind} batch: ${batch.nodes.join(", ")}).`
        );
      }

      transactions.push({
        kind: batch.kind,
        nodes: batch.nodes,
        txHash,
        paidWei: batch.value,
        receipt,
      });
    }

    return {
      chain,
      nodes: quote.available,
      transactions,
      totalPaidWei,
    };
  }
}
