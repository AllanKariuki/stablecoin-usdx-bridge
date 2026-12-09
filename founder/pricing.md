# Pricing v2: pay with what you hold

v1 priced a 1% conversion fee as the business. The founder corrected the premise: **paying directly in KES, USD or crypto is the core, and conversion is optional.** So the money comes from payments, mostly the merchant side, not from converting. v1 is in [v1/pricing.md](v1/pricing.md).

## 1. The price list

| who | what | price | why |
|---|---|---|---|
| Customer | Hold any currency | free | "Holding should cost nothing" (v1 panel) |
| Customer | Pay a person on DAMP, in any held currency | **free** | The v3 panel's one new switching reason: "sending money cost clearly less than M-Pesa". Internal transfers cost DAMP almost nothing. |
| Customer | Pay a bill or a shop on DAMP | free | The merchant pays (below) |
| Customer | Convert between currencies (optional) | **1%**, shown before confirm | Unchanged. v3 panel acceptable range **0.11%–2.0%**, bargain at a median 0.5% ([pricing-curve.md](pricing-curve.md)) |
| Customer | M-Pesa top-up / withdrawal / pay an M-Pesa number | M-Pesa's own charge, at cost | CFO v1: absorbing it ate the margin |
| Merchant | Receive a payment, in any currency, and keep it | **free up to KES 500 equivalent; 0.5% above; capped at KES 200 equivalent** | Just under Lipa na M-Pesa Buy Goods (free ≤ KES 500, 0.55%, cap KES 200, from 7 Aug 2026; [competitors-v2.md](competitors-v2.md)). DAMP doesn't win on price; it wins on "keep USD or crypto, no cash-out". Above about 1% it would compete with cards instead. |
| Merchant | Convert what was received (optional) | 1% | Same as customers |

## 2. The ladder (merchant side)

| rung | price | for |
|---|---|---|
| Starter | the merchant fee above | any shop with a DAMP QR |
| Business | 0.4%, same cap, plus invoices, scheduled billing, team logins | merchants above KES 1M/month |
| Founding merchants | **0% for 6 months**, then Starter | the first 50 merchants recruited for the pilot (launch.md). True scarcity: the pilot is capped. |

## 3. Opening offers (time-boxed, server-enforced)

- The first round trip is free (built in #74).
- The first USD 100 converted at 0% within a party's first 60 days (built in #74).
- Founding merchants: 0% merchant fee for 6 months (to build with the merchant fee).

## 4. Margin (cfo.md, estimates)

A typical active customer-month earns KES 77.25: KES 45 from merchant fees and KES 32.25 from optional conversion. Free P2P costs about nothing. After variable costs, KES 58.80 (76%) is left. Merchant payments, not conversion, are the bigger line.

## 5. What to test with real buyers

- **Merchant fee:** 0.5% vs 0.3% with founding merchants in the pilot. Measure sign-up and the share of sales taken through DAMP.
- **Free P2P as the headline vs "pay with dollars"** on two waitlist landing pages. v3 suggests free sending moves mass-market buyers and "dollars/crypto" moves holders.

## 6. Price objections (v3, verbatim; research, not ad copy)

- "If I could pay with it at my usual shops and sending money cost clearly less than M-Pesa, and a neighbour I know had already used it." (P011)
- "The 1% conversion fee takes from small savings." (P019; conversion is now optional, which answers this)
- "Proof that it pays more than M-Shwari or Ziidi on my shillings." Interest is still the competing "price" for savers.
