# vault2qr

**Your dollars earn yield until the moment you pay a local QR code.**

vault2qr is a USDC account on Stellar. The balance sits in a DeFindex vault (Blend underneath) and earns interest. When you scan a merchant's everyday QR code (VietQR, PIX, QR Ph), the app redeems exactly what you need from the vault and pays the merchant in local currency through Gaian. The merchant never touches crypto, and you never move money out of savings by hand.

Built for the Stellar **Build Your Bridge** hackathon, track *Stellar Payments with Fystack & Gaian*.

> Status: work in progress (hackathon week, December 2026).

## The problem

Earning yield and spending day to day are still separate steps. Wallets that offer yield make you withdraw before you can spend. The products that join the two (yield-bearing card accounts) require a card, which does not help where people pay by local QR.

## How a payment works

1. **Scan.** The user scans the merchant's QR. Gaian decodes it and returns a quote valid for 120 seconds (local amount, USDC total with fees, quote id).
2. **Redeem (Soroban).** Our `spending-rules` contract checks the user's on-chain limits, pulls the needed vault shares, redeems them in the DeFindex vault and sends the USDC to the user's own account. The quote id is logged in a contract event.
3. **Pay (classic tx).** One path payment, signed by the user, changes the vault's USDC into the USDC Gaian takes and delivers the exact amount to Gaian with the order's memo.
4. **Settle.** Gaian pays the merchant in local currency. The rest of the balance keeps earning.

With fast pay the user signs the payment (step 3) first. The server withdraws from savings only after checking that signature against the Gaian order, then sends the payment. One signature covers both steps, and nobody else can trigger a withdrawal through the app.

### Spending rules, enforced on chain

Vault shares stay in the user's wallet (self-custody). The user can approve the rules contract once to enable **fast pay**:

| | Fast pay (approve given) | Manual |
|---|---|---|
| Who triggers step 2 | App relayer key | User signature |
| Signatures per payment | 1 | 2 |
| Daily USDC limit | Enforced by contract | Enforced by contract |
| Minimum balance left in vault | Enforced by contract | Enforced by contract |
| Where redeemed USDC goes | Always the user's own account | Always the user's own account |

Even if the app server is compromised, it can only move up to the daily limit, and only into the user's own wallet.

## Stellar tools used

- **Soroban** smart contract (Rust, `soroban-sdk`): spending rules and spend log
- **DeFindex** vault (with **Blend** strategy): yield on idle USDC
- **Gaian** API: QR decoding, quotes, local-currency payout to merchants
- **Reflector** oracle: local-currency value of the balance
- **Freighter** wallet
- **Fystack**: planned
- **Circle USDC** on Stellar

## Repository layout

```
contracts/spending-rules/   Soroban contract + unit tests (mock DeFindex vault)
apps/web/                   Next.js app: UI and server-side route handlers (Gaian, DeFindex)
```

## Running locally

Requirements: Rust with the `wasm32v1-none` target, [Stellar CLI](https://developers.stellar.org/docs/tools/cli), Node.js 20+, pnpm.

```bash
# Contract
cargo test
stellar contract build

# Web app
cp apps/web/.env.example apps/web/.env.local   # fill in keys
pnpm install
pnpm dev
```

### Wallet

Use the Freighter browser extension (now called Varial) on **Test Net**, with test XLM from [Friendbot](https://friendbot.stellar.org).

On testnet the wallet may show a $0 balance and warn "Insufficient funds for fee" even when the account has XLM: version 5.54.0 asks a balance service that reports funded testnet accounts as empty. Press **Got it** and confirm as usual; the transaction goes through.

## Deployed contracts (testnet)

| Contract | Address |
|---|---|
| spending-rules | [`CAQOL6XD7E67DQT3HJEXSBWKZWQ3JKQTOOBVX5TL3ONOJMMIVUACNCI7`](https://stellar.expert/explorer/testnet/contract/CAQOL6XD7E67DQT3HJEXSBWKZWQ3JKQTOOBVX5TL3ONOJMMIVUACNCI7) |
| DeFindex USDC vault | [`CCJ4JN3P43BHLZU7N63C73R3SDOIUG22Q77CXWK4DFM2XR7MAA3DYTZQ`](https://stellar.expert/explorer/testnet/contract/CCJ4JN3P43BHLZU7N63C73R3SDOIUG22Q77CXWK4DFM2XR7MAA3DYTZQ) |
| Vault asset (Blend test USDC) | [`CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU`](https://stellar.expert/explorer/testnet/contract/CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU) |

## Team

- Nazan Ertekin
- Büşra

## License

MIT
