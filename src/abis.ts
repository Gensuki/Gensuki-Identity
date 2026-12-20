import { parseAbi } from "viem";

export const XDOMAIN_REGISTRY_ABI = parseAbi([
  "function registerDomain(string[] nodes, address resolverAddress, string referrerNode) payable",
  "function records(string node) view returns (uint256 tokenId, address resolverAddress, address owner)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function referralPercentage() view returns (uint256)",
  "function cashbackPercentage() view returns (uint256)",
]);

export const DOMAIN_STORAGE_ABI = parseAbi([
  "function isDomainExist(string node) view returns (bool)",
  "function getDomainOwner(string node) view returns (address)",
  "function getResolver(string node) view returns (address)",
  "function getTokenId(string node) view returns (uint256)",
  "function getPrice(string[] nodes) view returns (uint256)",
  "function getTextRecord(string node, string key) view returns (string)",
  "function getAllRootDomains() view returns (string[])",
  "function getFreeDomainsCount(address user) view returns (uint256)",
  "function registeredFreeDomains(address user) view returns (uint256)",
  "function minDomainLength() view returns (uint256)",
  "function maxDomainLength() view returns (uint256)",
  "function referralPercentage() view returns (uint256)",
  "function cashbackPercentage() view returns (uint256)",
]);

export const ADDRESS_RESOLVER_ABI = parseAbi([
  "function getWalletAddress(string node) view returns (address)",
]);

export const BLACKLIST_ABI = parseAbi([
  "function isBlacklisted(string nodeBase) view returns (bool)",
]);
