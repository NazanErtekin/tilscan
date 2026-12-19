// Market exchange rates from Reflector, a price oracle on Stellar. Its fiat prices are read
// on mainnet, because the testnet oracle lists fewer currencies. Reading is a simulation: it
// needs no signature, costs nothing, and payments stay on testnet.

import { Account, BASE_FEE, Contract, Networks, TransactionBuilder, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";

const MAINNET_RPC_URL = "https://mainnet.sorobanrpc.com";
// "Fiat exchange rates" on https://developers.stellar.org/docs/data/oracles/oracle-providers
const FIAT_ORACLE_ID = "CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC";
const DECIMALS = 14;
// Prices are updated every 5 minutes. After three missed updates we call them old.
const MAX_AGE_SECONDS = 15 * 60;

/** What the oracle's lastprice returns: the price of one unit in USD, and when it was set. */
export type PriceData = { price: bigint; timestamp: bigint };

/** Local currency per 1 USD, or null when there is no price or it is too old to compare with. */
export function toMarketRate(data: PriceData | null | undefined, nowSeconds: number): number | null {
  if (!data || data.price <= BigInt(0)) return null;
  if (nowSeconds - Number(data.timestamp) > MAX_AGE_SECONDS) return null;
  return 10 ** DECIMALS / Number(data.price);
}

/** Market rate for a currency code such as "BRL". Null when Reflector doesn't list it (VND, THB, IDR). */
export async function getMarketRate(currency: string, user: string): Promise<number | null> {
  const asset = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Other"), xdr.ScVal.scvSymbol(currency)]);
  const tx = new TransactionBuilder(new Account(user, "0"), { fee: BASE_FEE, networkPassphrase: Networks.PUBLIC })
    .addOperation(new Contract(FIAT_ORACLE_ID).call("lastprice", asset))
    .setTimeout(30)
    .build();
  const sim = await new rpc.Server(MAINNET_RPC_URL).simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim) || !sim.result) return null;
  return toMarketRate(scValToNative(sim.result.retval) as PriceData | null, Date.now() / 1000);
}

/** How a quoted rate compares with the market, e.g. "5.7% lower". Lower means less local money per dollar. */
export function compareRates(quoted: number, market: number): string {
  const percent = ((quoted - market) / market) * 100;
  const size = Math.abs(percent).toFixed(1);
  if (size === "0.0") return "The same";
  return `${size}% ${percent < 0 ? "lower" : "higher"}`;
}
