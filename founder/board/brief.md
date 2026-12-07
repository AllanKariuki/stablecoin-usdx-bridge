# Board brief: DAMP / USD-X

(Self-contained: the board members cannot see any other conversation.)

## The idea
- **What it is:** a Kenya-first custodial money app. One account holds Kenyan shillings (KES), USD, EUR, GBP, crypto (BTC, ETH, SOL) and USD-X, a USD stablecoin the company issues itself on Ethereum and Solana, backed 1:1 by reserves with published attestations.
- **Target customer (founder's choice):** mass-market Kenyan consumers. Companies and merchants are secondary.
- **Pricing:** undecided. Every fee in the built system is currently 0 (issuance, redemption, transfer, withdrawal). There is an FX spread on conversions. The founder wants a pricing model recommended.
- **Budget and runway:** unknown.
- **Stage:** the software is largely built by a small team but has never run live. No customers, no revenue, no licence yet. The founder has explicitly chosen "real money with regulatory intent", not demo grade.

## What is already built (feature list)
- Multi-currency custodial wallets (fiat + crypto + USD-X); no external crypto deposits/withdrawals yet (crypto is acquired by converting fiat inside the app).
- Pay anyone in any currency; the payer picks any wallet and the payee receives in their own currency at a quoted rate, converted atomically.
- Deposits and withdrawals via M-Pesa and banks.
- Invoices, payment requests with links/QR, merchant QR/point-of-sale, scan-to-pay.
- Bill pay to billers (utilities, airtime, TV, streaming), saved merchants, subscriptions.
- Scheduled and recurring payments.
- Crypto limit/stop orders and price charts.
- Budgets, spend categories, savings goals, insights.
- Loans with an internal credit score, staff underwriting (dual approval above a threshold), repayment schedules.
- Micro-insurance (device, hospital cash, travel, life, home, motor) with premiums and claims.
- Investments (stocks, bonds, funds) planned next.
- Staff ops console: KYC review, compliance alerts and cases, reserve reconciliation, treasury exposure, maker-checker approvals, audit trail, support tickets.

## Context a stranger needs
- Kenya's dominant money rail is M-Pesa (mobile money). Any consumer money app competes with it and also depends on it.
- In Kenya, holding customer money, issuing a stablecoin, lending, insurance and investments are each regulated activities; the founder has no licences yet.
