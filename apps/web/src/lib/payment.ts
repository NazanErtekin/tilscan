// The payment to Gaian, shared by the browser (builds and signs it) and the server
// (checks it, sends it). One classic operation changes the vault's USDC into the USDC
// Gaian takes and delivers the exact amount to its deposit address, so the user signs once.

import { type Account, Asset, Memo, Operation, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { CLASSIC_FEE, NETWORK_PASSPHRASE, parseAsset, SAVINGS_ASSET } from "./soroban";

/** Circle's testnet USDC, the only asset Gaian's sandbox accepts on Stellar. */
export const GAIAN_ASSET = "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

export type Order = {
  orderId: string;
  quoteId: string;
  user: string;
  depositAddress: string;
  memo: string; // ties the payment to the order; Gaian refuses a payment without it
  amount: string; // USDC Gaian must receive, as a decimal string
  expiresAt: number; // epoch ms
};

/** Answer of POST /api/orders. `token` is the server's seal on `order`. */
export type OrderResponse = { order: Order; token: string; path: string[]; fastPay: boolean };

/**
 * Answer of POST /api/pay/submit, which is safe to repeat.
 * - paid: Gaian paid the shop
 * - settling: not known yet, ask again
 * - failed: the payment can never land, so the money is still in the wallet
 * - refused: Gaian got the payment but did not pay the shop
 */
export type SubmitResponse = { state: "paid" | "settling" | "failed" | "refused"; hash: string };

export type ApiError = { error: string; uncertain?: boolean };

const assetText = (a: Asset) => (a.isNative() ? "native" : `${a.getCode()}:${a.getIssuer()}`);
const toAsset = (t: string) => (t === "native" ? Asset.native() : parseAsset(t));

export function buildPaymentTx(account: Account, order: Order, path: string[], sendMax: string): Transaction {
  return new TransactionBuilder(account, {
    fee: CLASSIC_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
    timebounds: { minTime: 0, maxTime: Math.floor(order.expiresAt / 1000) },
  })
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: SAVINGS_ASSET,
        sendMax,
        destination: order.depositAddress,
        destAsset: parseAsset(GAIAN_ASSET),
        destAmount: order.amount,
        path: path.map(toAsset),
      }),
    )
    .addMemo(Memo.text(order.memo))
    .build();
}

export { assetText };
