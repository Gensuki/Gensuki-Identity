import type { Address, Hash, PublicClient, TransactionReceipt, WalletClient } from "viem";

export type IdentityChainKey = "ETH" | "BASE" | "POLYGON";

export type AttestationStatus = "verified" | "unverified";

export interface AgentSkill {
  id: string;
  name: string;
  version: string;
  description: string;
  codeUrl: string;
  endpoint?: string;
  capabilities?: string[];
  installCommands?: {
    npm?: string;
    claude?: string;
    antigravity?: string;
    other?: string;
  };
}

export interface IdentityMetadata {
  identityType?: "user" | "agent";
  displayName?: string;
  bio?: string;
  avatar?: string;
  banner?: string;
  website?: string;
  socials?: {
    twitter?: string;
    github?: string;
    discord?: string;
    telegram?: string;
    email?: string;
  };
  customLinks?: Array<{ label: string; url: string }>;
  agent?: {
    skills?: AgentSkill[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface AttestationSummary {
  status: AttestationStatus;
  isVerified: boolean;
  identityType: "user" | "agent";
  verifiedTwitter: string;
  verifiedDiscord: string;
  verifiedGithub: string;
  attestedAt: string | null;
  updatedAt?: string;
}

export interface ResolveDomainResponse {
  chain: IdentityChainKey;
  node: string;
  exists: boolean;
  isBlacklisted: boolean;
  isVerified: boolean;
  attestationStatus: AttestationStatus | "pending" | "rejected" | "revoked";
  owner: Address | null;
  tokenId: string;
  resolvedAddress: Address | null;
  resolverContract: Address | null;
  metadataUri: string | null;
  metadata?: IdentityMetadata | null;
  attestation?: AttestationSummary | null;
}

export interface OwnedDomainItem {
  node: string;
  chain: IdentityChainKey;
  tokenId: string;
  ownerAddress: Address;
  resolverAddress: Address | string;
  identityType: string;
  metadataUri: string;
  displayName: string;
  avatar: string;
  banner: string;
  tokenImage: string;
  image: string;
  isVerified: boolean;
  attestationStatus: string;
}

export interface OwnedDomainsResponse {
  address: Address;
  count: number;
  identities: OwnedDomainItem[];
}

export interface ResolveAddressResponse {
  chain: IdentityChainKey;
  node: string;
  exists: boolean;
  isBlacklisted: boolean;
  owner: Address | null;
  resolvedAddress: Address | null;
  resolverContract: Address | null;
}

export interface AttestationStatusResponse {
  chain: IdentityChainKey;
  node: string;
  exists: boolean;
  isBlacklisted: boolean;
  owner: Address | null;
  resolvedAddress: Address | null;
  tokenId: string;
  isVerified: boolean;
  attestationStatus: AttestationStatus;
  attestation: AttestationSummary | null;
}

export interface RegistrationQuote {
  chain: IdentityChainKey;
  nodes: string[];
  available: string[];
  unavailable: string[];
  blacklisted: string[];
  freeSlotsAvailable: number;
  freeNodes: string[];
  paidNodes: string[];
  totalPriceWei: bigint;
  payableWei: bigint;
}

export interface RegisterDomainParams {
  nodes: string[];
  chain?: IdentityChainKey;
  referrerNode?: string;
  resolverAddress?: Address;
  /** Optional safety cap (in wei). Aborts before signing if `payableWei > maxValueWei`. */
  maxValueWei?: bigint;
  walletClient?: WalletClient;
  waitForReceipt?: boolean;
}

export interface RegisterDomainBatchResult {
  kind: "free" | "paid";
  nodes: string[];
  txHash: Hash;
  paidWei: bigint;
  receipt?: TransactionReceipt;
}

export interface RegisterDomainResult {
  chain: IdentityChainKey;
  nodes: string[];
  transactions: RegisterDomainBatchResult[];
  totalPaidWei: bigint;
}

export interface GensukiIdentityClientConfig {
  /** Base URL of the Gensuki Identity API. Defaults to `https://app.gensuki.xyz`. */
  baseUrl?: string;
  /** Optional API key sent as `x-api-key` for higher rate limits (150+ req/min). */
  apiKey?: string;
  /** Custom `fetch` implementation. Defaults to global `fetch`. */
  fetch?: typeof globalThis.fetch;
  /** HTTP request timeout in milliseconds. Defaults to `10000`. */
  timeoutMs?: number;
  /** Your own RPC URLs per chain (required for on-chain reads/writes if `publicClients` is not provided). */
  rpcs?: Partial<Record<IdentityChainKey, string>>;
  /** Optional pre-configured viem `PublicClient` instances per chain. */
  publicClients?: Partial<Record<IdentityChainKey, PublicClient>>;
  /** Optional default viem `WalletClient` for `registerDomain()`. */
  walletClient?: WalletClient;
  /** Optional per-chain viem `WalletClient` map for `registerDomain()`. */
  walletClients?: Partial<Record<IdentityChainKey, WalletClient>>;
}

export class GensukiApiError extends Error {
  public readonly status: number;
  public readonly url: string;
  public readonly body: unknown;

  constructor(message: string, status: number, url: string, body: unknown) {
    super(message);
    this.name = "GensukiApiError";
    this.status = status;
    this.url = url;
    this.body = body;
  }
}
