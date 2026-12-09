# Board brief v2: DAMP

(Self-contained: board members cannot see any other conversation.)

## The idea
- **What it is:** a Kenya-first custodial money app. One account holds KES, USD and crypto (BTC, ETH, SOL) and USD-X (a USD token the company issues, backed 1:1 by reserves with published attestations). **Users pay directly in whichever currency they hold:** to friends, merchants (QR/point of sale), billers, invoices and payment requests. If payer and payee hold different currencies, the app can convert at a quoted rate, but conversion is an optional feature, not required to pay. A merchant can accept KES, USD or crypto and keep what it receives.
- **Target customer:** mass-market Kenyan consumers who use M-Pesa daily, especially the subset who already hold dollars or crypto and today must cash out through P2P or exchanges before spending. Merchants are the second side of the network.
- **Pricing:** undecided; fees are configurable. A previous review priced a 1% conversion fee; the founder says conversion is not the core.
- **Budget and runway:** unknown. **Stage:** largely built, never run live, no customers, no revenue, no licence. The founder chose "real money with regulatory intent".

## Built already
Multi-currency custodial wallets; pay-anyone in any held currency (with optional auto-convert); M-Pesa and bank deposits/withdrawals; invoices, payment requests with links/QR, merchant QR/POS and scan-to-pay; bill pay; scheduled payments; crypto limit/stop orders; budgets and savings goals; loans; micro-insurance; an ops console (KYC, compliance, reserve reconciliation, treasury, maker-checker, audit, support). Feature switches allow launching with a subset.

## Context a stranger needs
- M-Pesa is Kenya's dominant money rail; every consumer money app competes with and depends on it.
- Holding customer money, issuing a token, offering crypto custody (VASP regime, 2026 regulations; reportedly no VASP licences issued as of late Nov 2026), lending, insurance and investments are separately regulated in Kenya; the company holds no licence yet.
- A prior simulated buyer panel on a "dollar savings account" pitch: 0/20 buys, then 1/20 after adding trust features. 19/20 cited trust (no licence, fear of money getting stuck); later "need" rose (low earners have no surplus to hold). The one buyer already bought USDT on Binance P2P.
- Competitor research found Grey (USD accounts with M-Pesa in/out, about 1% plus $0.50, and a card for spending the USD balance), Chipper Cash (cards), M-Pesa GlobalPay (a card that spends KES at a 3.5% markup), and Binance P2P / Yellow Card for USDT. The research did not look for, and did not find, a Kenyan app where local merchants and billers accept and keep crypto or dollars directly. Treat that as unverified.
