import type { Chain } from "viem";
import { base, mainnet, polygon } from "viem/chains";
import type { IdentityChainKey } from "./types.js";

export const DEFAULT_API_BASE_URL = "https://app.gensuki.xyz";
export const IRYS_METADATA_TXT_KEY = "irys.metadata";

export interface IdentityChainContracts {
  readonly StringLib: `0x${string}`;
  readonly AddressResolver: `0x${string}`;
  readonly Blacklist: `0x${string}`;
  readonly XDomainRegistry: `0x${string}`;
  readonly DomainStorage: `0x${string}`;
}

export interface IdentityChainConfig {
  readonly key: IdentityChainKey;
  readonly label: string;
  readonly chainId: number;
  readonly nativeSymbol: string;
  readonly explorerUrl: string;
  readonly chain: Chain;
  readonly contracts: IdentityChainContracts;
}

export const IDENTITY_CHAINS: Record<IdentityChainKey, IdentityChainConfig> = {
  BASE: {
    key: "BASE",
    label: "Base",
    chainId: base.id,
    nativeSymbol: "ETH",
    explorerUrl: base.blockExplorers.default.url,
    chain: base,
    contracts: {
      StringLib: "0xa0be020fDf9653d63432Fd2e6D66576a4F90a749",
      AddressResolver: "0xD8CcB10b69D6a1A9C86f5C95A7dFb84c26A8f71c",
      Blacklist: "0x4249Ee77A30E2b117212AdBa01be8c58556357c2",
      XDomainRegistry: "0xC80B9C6363af45451ed8ECD7FcB552aF3a521136",
      DomainStorage: "0x105ea59097695FF14051A2e0853c499907bc47CE",
    },
  },
  POLYGON: {
    key: "POLYGON",
    label: "Polygon",
    chainId: polygon.id,
    nativeSymbol: "POL",
    explorerUrl: polygon.blockExplorers.default.url,
    chain: polygon,
    contracts: {
      StringLib: "0xF53F5Fd80AbE7c2c76b1222606A1D29427a75250",
      AddressResolver: "0x11C01c9D8f76893DE1858ad2D920A5E6f39e570D",
      Blacklist: "0x70b8F72108401641EC658c8660ea1cFb03Eb4e6E",
      XDomainRegistry: "0x7aB8255aD9cA14A5B00141c792f680d82AAd032A",
      DomainStorage: "0xb81b78574e53a65DBf4b9cEAcdDef72747466945",
    },
  },
  ETH: {
    key: "ETH",
    label: "Ethereum",
    chainId: mainnet.id,
    nativeSymbol: "ETH",
    explorerUrl: mainnet.blockExplorers.default.url,
    chain: mainnet,
    contracts: {
      StringLib: "0xaf57126aF714C8823AE0278046800fE77737310B",
      AddressResolver: "0xc31edD14C387199F0704f117e2246Ee78933E051",
      Blacklist: "0xc6E0034bD05240C727caD170ABEc50eB268232b8",
      XDomainRegistry: "0xD30057c712d13B901b488f494F97A48caa1CD1Fc",
      DomainStorage: "0x53ECa020BC31034686aCe865Af12a056283D6e55",
    },
  },
};

export const IDENTITY_CHAIN_LIST: readonly IdentityChainConfig[] = [
  IDENTITY_CHAINS.BASE,
  IDENTITY_CHAINS.POLYGON,
  IDENTITY_CHAINS.ETH,
];

export function isSupportedIdentityChain(value: string): value is IdentityChainKey {
  return value === "ETH" || value === "BASE" || value === "POLYGON";
}
