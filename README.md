<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png">
    <img src="docs/images/logo-light.png" alt="Tilscan" height="56">
  </picture>
</h1>

[![Stellar testnet](https://img.shields.io/badge/Stellar-testnet-0F5132)](#deployed-contracts-testnet)
[![Soroban contract in Rust](https://img.shields.io/badge/Soroban-Rust-B7410E)](contracts/spending-rules/src/lib.rs)
[![Sign-in with Cavos](https://img.shields.io/badge/Sign--in-Cavos-6D28D9)](https://cavos.xyz)
[![Market rate from Reflector](https://img.shields.io/badge/Market_rate-Reflector-0369A1)](https://reflector.network)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black)](apps/web)
[![MIT License](https://img.shields.io/badge/License-MIT-blue)](LICENSE)

**Your dollars earn interest until the moment you pay a shop's QR code.**

Tilscan keeps your USDC in a savings vault on Stellar. When you scan a shop's everyday QR code, such as VietQR or PIX, it takes out only what the payment needs, and Gaian pays the shop in local money. The shop needs nothing new and never touches crypto.

- **[Watch the demo video](https://youtu.be/OmpbyTgcU70)**
- **[Open the live demo](https://tilscan.vercel.app)**

Built for the Stellar **Build Your Bridge** hackathon, track *Stellar Payments with Fystack & Gaian*, by members of [GTU Blockchain](https://github.com/GTU-Blockchain). Everything runs on Stellar testnet and the Gaian sandbox, so no real money moves.

![The Tilscan landing page: "Still earning on Christmas morning", a live savings balance and a lit Christmas tree](docs/images/landing.png)

| Sign in with Google, email or Freighter | Savings keep earning | Next to the market rate | The shop is paid | Read from Stellar |
|---|---|---|---|---|
| ![Welcome screen with the buttons "Continue with Google or email" and "Connect Freighter"](docs/images/signin.png) | ![Home screen with the savings balance and the interest rate](docs/images/home.png) | ![Confirm screen: PADARIA SOL gets 10 reais, with Gaian's rate and the market rate from Reflector](docs/images/confirm.png) | ![Receipt: Paid. Merry Christmas!](docs/images/receipt.png) | ![Activity: payments to shops in Brazil and Vietnam](docs/images/activity.png) |

The receipt and the activity list show two payments from savings that Gaian's sandbox completed. On Stellar testnet: [65,000 ₫ to a shop in Vietnam](https://stellar.expert/explorer/testnet/tx/814c42d26d9360a0f3ec2adb332b1047a823b971fabf5f97fa89e642d218780c) and [R$ 27 to a shop in Brazil](https://stellar.expert/explorer/testnet/tx/8a54d609a09a324077ac1a9a8b5ea23172a2ca0a025a5785b54f7d073be529a2). The shops are made up. Fast pay works with the sandbox too: [this R$ 27 payment](https://stellar.expert/explorer/testnet/tx/585a0f8a4ae276c737c671c4eebe7e4b3348af4d011925bb4ff9cbf7c28e8e4f) needed one approval.

## The problem

Earning interest and spending day to day are still separate steps. Wallets that offer interest make you withdraw before you can spend. Products that join the two usually need a card, and that doesn't help where shops take a local QR code instead.

## The solution

Tilscan turns savings into something you can spend directly. Your USDC stays in a DeFindex vault and earns interest. When you scan a shop's QR code, a Soroban contract checks your limits and takes out only what the payment needs. Gaian then pays the shop in local money, and the rest keeps earning.

## What makes it different

Some wallets pay interest. Others can pay a local QR code. Tilscan does both from one balance, with limits that a contract enforces.

- **You pay straight from savings.** There is no separate spending balance to top up. Your money earns until you pay, and only what the payment needs is taken out.
- **No cashing out first.** You don't have to sell USDC on an exchange, move money to a bank or carry a card. The USDC goes from savings through your own wallet to Gaian, which pays the shop.
- **Nothing changes for the shop.** It keeps the QR code it already has and receives local money. It needs no app, no wallet and no crypto.
- **Your limits are on chain.** A Soroban contract checks your daily limit and the amount that always stays in savings. Our server can't get around them.
- **No wallet to install.** Sign in with Google or an email address and you have a Stellar wallet. If you already use Freighter, connect that instead.
- **You stay in control.** The vault shares are in your wallet, and money the contract takes out of savings can only go to you.

## How a payment works

```mermaid
sequenceDiagram
    actor U as You
    participant T as Tilscan
    participant G as Gaian
    participant R as spending-rules (Soroban)
    participant V as DeFindex vault (Blend)
    participant S as Shop

    U->>T: Scan the shop's QR code
    T->>G: Ask for a price
    G-->>T: Local amount and USDC total
    U->>R: Approve the withdrawal
    R->>V: Redeem only what the payment needs
    R->>R: Check the daily limit and the minimum that stays
    R-->>U: USDC arrives in your own wallet
    U->>G: Approve one path payment with the order's memo
    G->>S: Pay in local money
    T-->>U: Receipt
```

1. **Scan.** Gaian reads the code and returns a price, which the app holds for 2 minutes. Next to it you see the market rate from Reflector, when it lists the currency.
2. **Take from savings.** Our contract redeems the vault shares, checks your limits and sends the USDC to your own wallet. If a limit is broken, the whole transaction is undone.
3. **Pay.** One path payment changes the vault's USDC into Circle USDC and delivers the exact amount to Gaian.
4. **Done.** Gaian pays the shop. The rest of your savings never stopped earning.

If the payment fails after the withdrawal, the money is in your own wallet. The app offers to try again or to put it back in savings. If the result isn't known yet, it says so instead of letting you pay twice.

### Adding money and taking it out

Your USDC can be in two places. In **savings** it earns interest and you can pay shops with it. In your **wallet** it does neither until you add it to savings.

- **Add money** moves USDC from your wallet into savings, with one approval. On testnet, **Add $10 of test USDC** buys the USDC first and then adds it, so it needs two.
- **Take money out** (under **Account**) moves it back to your wallet, where it stops earning. Your payment limits don't apply, because the money stays yours.

The balance on the home screen is your savings only.

### Limits are enforced on chain

You set a daily limit and an amount that always stays in savings. The `spending-rules` contract checks both on every payment, and the vault shares stay in your wallet.

By default you approve each payment twice: the withdrawal and the payment. With **fast pay**, you allow the contract to use your vault shares once, and then approve each payment once. The app's relayer key does the withdrawal.

| | Standard | Fast pay |
|---|---|---|
| Approvals per payment | 2 | 1 |
| Who starts the withdrawal | You | The app's relayer key |
| Daily limit and minimum balance | Enforced by the contract | Enforced by the contract |
| Where the withdrawn USDC can go | Only your own wallet | Only your own wallet |

Even a stolen relayer key could only move up to your daily limit, and only into your own wallet.

## How it uses Stellar

- **Soroban.** The [`spending-rules`](contracts/spending-rules/src/lib.rs) contract, written in Rust, enforces the limits, refuses to use a quote twice and records each withdrawal in an event.
- **DeFindex and Blend.** Savings sit in our own DeFindex vault, which lends the USDC through Blend to earn interest.
- **Path payments.** One classic operation converts the USDC and pays Gaian, so you sign once for both.
- **Vault shares as a token.** Fast pay is a token allowance on the shares, with an expiry date. You can switch it off at any time.
- **Horizon and Soroban RPC.** Balances, limits and the activity list come straight from the network. There is no database.
- **Cavos.** Signing in with Google or email gives you a normal Stellar account, with no extension and no seed phrase. It approves the same transactions as Freighter, including fast pay. The app opens the account on testnet and fills it with free test XLM.
- **Reflector.** Before you pay, the app reads the market rate from Reflector's price oracle and shows it next to Gaian's rate, so you can compare them. This is the one thing read from mainnet, because the testnet oracle lists fewer currencies. It is only information: if Reflector has no fresh price, or doesn't list the currency (such as the Vietnamese dong), the row is left out and you can still pay.
- **Freighter** is the other way to connect, for people who already have a Stellar wallet.

**Gaian** reads the QR codes, sets the price and pays the shop. Fystack is not used yet.

## Try it

You need a browser and a Google account or an email address. There is nothing to install.

1. Open [tilscan.vercel.app/app](https://tilscan.vercel.app/app).
2. Choose **Continue with Google or email** and sign in. Your testnet account opens with free test XLM.
3. Choose **Add money**, then **Add $10 of test USDC**. It buys test USDC with your test XLM and puts it in savings, so it asks for two approvals.
4. Open **Account**, then **Limits**, and save your limits. You can turn on fast pay there too.
5. Choose **Scan to pay**, then **Use this sample code**, and pay. The confirm screen shows Gaian's test rate and the live market rate.

Use the same browser when you come back. The wallet key stays in the browser you signed in with, so an email you used on your computer won't open that wallet on your phone. To try a second device, sign in there with another email; it gets its own wallet.

### With Freighter

Use a desktop browser with the [Freighter](https://www.freighter.app/) extension. Switch it to **Test Net**, get free test XLM from [Stellar Lab](https://lab.stellar.org/account/fund), choose **Connect Freighter** and continue from step 3. The button only appears when the extension is installed.

Freighter is now called Varial in some versions. On testnet it may show a $0 balance and warn "Insufficient funds for fee" even when the account has XLM. Not everyone sees this: for some users the wallet reads balances from a newer service that reports funded testnet accounts as empty. Press **Got it** and confirm as usual.

## Run it locally

You need Node.js 20.9 or newer and pnpm.

```bash
git clone https://github.com/NazanErtekin/tilscan.git
cd tilscan
pnpm install
cp apps/web/.env.example apps/web/.env.local
pnpm dev
```

The example file already has the testnet addresses. To make payments, add your Gaian sandbox values: `GAIAN_API_KEY`, `GAIAN_API_SECRET`, `GAIAN_BASE_URL` and `GAIAN_TEST_USER_ID`. Without them the app shows test prices and can't pay. Fast pay also needs `RELAYER_SECRET_KEY`, the key of the relayer set in the contract; without it the app asks for two approvals. Signing in with Google or email needs `NEXT_PUBLIC_CAVOS_APP_ID`, an App ID from [Cavos](https://cavos.xyz) that allows `http://localhost:3000/app`; without it the app offers Freighter only.

### Contract

You need Rust with the `wasm32v1-none` target and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli).

```bash
cargo test               # 22 tests, against a mock vault
stellar contract build
```

## What is simplified on testnet

- **Two kinds of test USDC.** Blend lends its own test USDC, while Gaian takes Circle's. The payment converts between them in a testnet pool whose rate is unrealistic, so most of the withdrawn USDC stays in your wallet after paying. With one USDC, as on mainnet, this conversion isn't needed.
- **One identity.** Gaian requires an identity check. The demo uses one approved sandbox user for everyone. Signing in with Google or email opens a wallet; it is not an identity check.
- **One vault manager.** A single key manages our vault, which is fine for a demo but not for real money.
- **A test rate.** The rate you pay comes from Gaian's sandbox, not from a live market. In the screenshot above it is R$ 5.35 per dollar, while the market rate is R$ 5.67. The total also includes the fees in Gaian's quote, about $0.10 of the $1.98. The app charges exactly what Gaian quotes and adds nothing on top. We show the market rate so you can see the difference.
- **One browser per wallet.** A wallet opened with Google or email works only in the browser where it was created. Opening it on a second device needs a recovery step, such as a passkey, which we haven't added yet.
- **Freighter needs a computer.** Its extension doesn't run in phone browsers. On a phone, sign in with Google; we tested signing in and paying that way.
- **Closing the page** in the middle of a payment can leave the money in your wallet. It is safe, and **Add money** puts it back in savings.

## What's next

1. **More ways to use a phone.** Paying from a phone already works with Google sign-in. Next, let people open their wallet on a second device, and connect mobile wallets, for example with WalletConnect.
2. **An identity check for each user.** Add the check after sign-in, so everyone pays under their own name instead of the shared sandbox user.
3. **Mainnet.** Use one USDC for savings and payments, put the vault behind more than one key, and have the contract audited before real money moves.

## Deployed contracts (testnet)

| Contract | Address |
|---|---|
| spending-rules | [`CAQOL6XD7E67DQT3HJEXSBWKZWQ3JKQTOOBVX5TL3ONOJMMIVUACNCI7`](https://stellar.expert/explorer/testnet/contract/CAQOL6XD7E67DQT3HJEXSBWKZWQ3JKQTOOBVX5TL3ONOJMMIVUACNCI7) |
| DeFindex USDC vault | [`CCJ4JN3P43BHLZU7N63C73R3SDOIUG22Q77CXWK4DFM2XR7MAA3DYTZQ`](https://stellar.expert/explorer/testnet/contract/CCJ4JN3P43BHLZU7N63C73R3SDOIUG22Q77CXWK4DFM2XR7MAA3DYTZQ) |
| Vault asset (Blend test USDC) | [`CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU`](https://stellar.expert/explorer/testnet/contract/CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU) |

## Repository layout

```
contracts/spending-rules/   Soroban contract and its tests
apps/web/src/app/           Landing page, app screens and API routes
apps/web/src/lib/           Stellar, QR and money code shared by browser and server
apps/web/src/server/        Gaian client, order checks and the relayer (server only)
```

## License

Tilscan is open source under the [MIT License](LICENSE). You can use, change and share the code, as long as you keep the copyright notice.
