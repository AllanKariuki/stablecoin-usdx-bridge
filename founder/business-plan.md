# DAMP (working name) · Business plan

**Verdict: Not yet**

- ✓ Each active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-months earns $58.80 before fixed costs (76% contribution).
- ✗ Year 1 operating LOSS: $25,351,332.
- ✓ Break-even is 1,701 active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-monthss a day against a capacity of 1000000.
- ✗ 0 of 20 simulated buyers buy (0%, the bar is 25%).

| key number | |
| --- | ---: |
| Price | $77.25 a active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-months |
| Profit margin at plan | 11% per active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-months |
| Break-even | 1,701 active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-monthss a day |
| Year 1 operating profit | $-25,351,332 |
| Startup spend | $10,000,000 |
| Cash needed before it pays for itself | $35,879,332 |
| Startup money earned back | not in year 1 |
| Buyer panel | 0 buy · 20 pass |

## The idea

- What it is: a Kenya-first, licensed-intent custodial money app where one account holds Kenyan shillings, US dollars and crypto (BTC, ETH, SOL, plus USD-X, a reserve-backed dollar token), and you **pay directly in whichever of them you hold**: to people, merchants, billers, invoices and QR tills. Conversion between currencies is an optional feature, not a step in paying.
- Who it is for: mass-market Kenyan adults who use M-Pesa daily, plus the growing group who already hold dollars or crypto and today must cash out to KES through P2P or exchanges before they can spend. Merchants and companies are the second side: they can accept KES, USD or crypto and keep what they receive.
- What it sells, at what price: undecided. Fees in the system are configurable; the founder wants the pack to recommend the model now that payments don't require conversion.
- Where and how: Kenya; a web app with M-Pesa and bank rails for KES in and out; an ops console for compliance, treasury and audit.
- Budget and constraints: budget and runway unknown; small technical team; software largely built, never run live, no customers or revenue, no licence. The founder has decided the bar is real money with regulatory intent.
- Changed since the first review (founder/v1/): the first review assumed revenue from a 1% conversion fee on a "dollar account". The founder corrected the premise: paying in crypto, dollars or shillings directly is the core; conversion is just a feature.

## Summary

**What it is:** DAMP is one account for shillings, dollars and crypto. You pay people, shops and bills directly from whichever you hold, with no cashing out first. Conversion is optional. Sending to anyone on DAMP is free, and shops keep what they're paid.

**Verdict: Not yet.**
- Each active customer-month contributes **KES 58.80 (76%)**: merchant fees KES 45 plus optional conversion KES 32.25, minus variable costs.
- Break-even is about **51,000 active customers**.
- Year 1 runs at an operating **loss of about KES 25.4M**, and about KES 35.9M is needed before payback, excluding regulatory capital.
- **0 of 20** simulated buyers buy.

Every cost is an estimate, and the panel is simulated buyers. Not financial, legal or tax advice. The v1 review ("dollar account") is in [v1/](v1/summary.md).

**What has to change:**
1. **Prove both sides with real people, not a model** (`/founder-launch`): a merchant pilot (≥ 30 of 100 merchants commit, ≥ 10 want to keep USD or stablecoin) and the waitlist A/B (free sending vs spend-your-dollars).
2. **Get the licence route right** (`/founder-ops`): e-money for KES and USD plus VASP for crypto custody. Use a licensed third-party stablecoin rather than issuing USD-X (KES 300M issuer capital reported).
3. **Lead with free sending and dollars; let crypto be opt-in** (`/founder-marketing`, `/founder-brand`).

**Board vs panel:**
- **Board:** 2 fund-if, 1 pass. Monopoly now funds on merchant acceptance as a possible network effect. Offers passes on the same two-sided risk.
- **Panel:** the licence wall dominates. The one new lever is free sending ("sending money cost clearly less than M-Pesa").

**Biggest risk:** the licence (VASP and e-money), then a cold start with no merchants. Mitigation: licence-first, and pilot merchants in one area before launch.

**To start:** counsel on the licence route and capital; 100 merchant conversations; the waitlist A/B.

**This week:** walk one market and hold the first 20 merchant conversations, using the script in launch.md. Book counsel.

## What the board said

**Vote: 2 fund if, 1 pass.** Average score **3.3 / 10** (Offers 3, Monopoly 3, Product 4). v1 was 2 fund if, 1 pass, average 3.0 ([v1](v1/board.md)).

Memos: [offers](board/offers.md), [monopoly](board/monopoly.md), [product](board/product.md). The v1 memos are in [board/v1](board/v1/).

**What changed:** the founder corrected the premise. Paying directly in whichever currency you hold is the core, and conversion is optional. Monopoly moved from PASS to FUND IF (merchant acceptance could be a network effect). Offers moved from FUND IF to PASS (buyers' belief that it will work is still near zero, and the new offer is two-sided and unproven). Product went up a point.

### Risks more than one member raised

1. **Trust and the licence** (all three). 19 of 20 simulated buyers cited it. No licence means no honest route to buyers, and custody of crypto adds the VASP regime on top.
2. **A two-sided cold start on an unverified premise** (all three). Merchants won't accept USD or crypto without payers, and payers gain nothing without merchants. Nobody has shown that a Kenyan merchant wants to *keep* USD or crypto.
3. **No focus** (Monopoly, Product). Ten features is a bank, not a product.
4. **Weak money among mass-market buyers** (Offers, Product). Low earners have no surplus. The dollar and crypto holders are a smaller group already served in part by Grey, Binance P2P and Yellow Card.

### Where they disagree

- **Offers passes and Monopoly funds on the same fact.** Offers sees two-sided acceptance as a reason no one moves first. Monopoly sees it as the one thing that could compound into a moat if a single area is won first.
- **Product credits the trust surface** (attestations, withdrawal status, support) as fixable by design. **Offers says features don't fix a belief problem; only a licence and proof do.**

### Conditions (merged checklist)

- [ ] **One wedge:** spend held dollars or crypto at a small set of real merchants in one area, plus pay people. Everything else stays behind the feature switches. *(offer, marketing, launch)*
- [ ] **A regulatory route before real money:** a licence application filed or a licensed partner holding funds, covering KES/USD e-money and crypto custody. *(ops)*
- [ ] **Real merchant evidence:** merchants who commit to accept, and keep, USD or crypto, and what share of their sales that is. *(launch: merchant pilot)*
- [ ] **Real buyer evidence:** a pre-sale or waitlist with a price, and a known cost per first customer. *(launch, marketing)*
- [ ] **The full money loop run live** with a tiny cohort, with failures recorded. *(launch)*
- [ ] **A visible trust surface:** attestations, withdrawal status and human support in the first screens. *(built in #73/#75)*
- [ ] **A guarantee on withdrawals.** *(built in #75)*
- [ ] **Disclosed runway and budget.** *(cfo; founder action)*

### The strongest version the board can see

Not "a bank for everyone", and not the v1 dollar savings account. It is **"spend your dollars and crypto in Kenya without cashing out"**, aimed first at people who already hold USD or USDT (Binance P2P users, freelancers, people receiving money from abroad), paying a **small, recruited set of merchants and billers in one area** who are happy to receive in KES, USD or crypto. Every payment shows what the payee receives. Conversion stays one tap away for people who want it. DAMP earns on the payment, not the conversion. The licence route and a real merchant pilot decide whether this exists at all.

## The competition

Research date: 2026-12-07. Public sources only. Wedge tested: top up from M-Pesa, hold USD, cash out in KES to M-Pesa, get paid in any currency. Raw rows: [competitors.csv](competitors.csv). Anything not found is blank or "not found".

### 1. Table (most direct first)

| Competitor | Type | Comparable price | Rating (source) | Positioning (their words) |
|---|---|---|---|---|
| [Grey](https://grey.co/send-money/kenya) | Direct | 1% conversion + USD 0.50 to M-Pesa; 0.8% (min $2) to receive by ACH ([US-to-Kenya page](https://grey.co/send-money/us-to-kenya)) | 3.9 / 5,229 Trustpilot; Apple 4.6 / 613 ([listing](https://apps.apple.com/gb/app/grey-finance/id1611983085)); Play 3.61 / 19.4K (third-party [appgoblin](https://appgoblin.info/apps/co.grey.mobile.android), not read on Play) | "Send money internationally from Kenya to the US, UK, Europe, Nigeria, and Ghana directly from your KES balance." |
| [Hurupay](https://tech-ish.com/2026/03/19/hurupay-u-s-bank-account-kenyans) | Direct | not found | not found | US bank account for Kenyans; Kenya launch 2026-03-18 (Tech-ish article only) |
| [Yellow Card](https://yellowcard.io/) | Direct (on/off-ramp) | not found on own site | not found | "The Infrastructure for Modern Money Movement" |
| [Binance P2P](https://www.binance.com/) | Substitute | No taker fee; USDT paid ~0.6% above CBK rate on 2026-11-24 ([stablecoininsider](https://stablecoininsider.org/usdt-to-kes/)) | not found | not found |
| [M-Pesa GlobalPay](https://www.safaricom.co.ke/mpesaglobalpay/about) | Indirect | 3.5% forex markup ([Business Daily, 2022](https://www.businessdailyafrica.com/bd/corporate/companies/safaricom-sets-3-5pc-fee-on-new-m-pesa-visa-card-payments-3843814)) | not found | not found (Safaricom pages returned 403) |
| [Payoneer](https://www.payoneer.com/pricing/) | Indirect | 1.2%-4% local bank withdrawal; USD 29.95 annual fee under $6k | not found | not found |
| [Equity Bank USD account](https://equitygroupholdings.com/ke/diaspora-account-opening/) | Substitute | No monthly charge/min balance (personal); SWIFT in KES 600 (search summary; tariff PDF not read) | not found | not found |
| [Chipper Cash](https://chippercash.com/) | Indirect | not found | 1.3 / 402 Trustpilot | not found |
| [Swypt](https://techcabal.com/2025/12/16/swypt-the-backend/) | Indirect | not found | not found | M-Pesa to stablecoin (TechCabal 403; search summary only) |
| [Wise](https://wise.com/gb/send-money/send-money-to-m-pesa) | Indirect | flat fee + %, not found | not found | sends to M-Pesa from abroad |
| [Ndovu](https://apps.apple.com/ke/app/ndovu-save-and-invest/id1579305298) | Broader (invest) | USD 5 minimum | 3.4 / 61 Apple KE | "Smarter Saving and Investing" |
| [Hisa](https://tech-ish.com/?p=69572) | Broader (invest) | not found | Play 2.0 (~400), App Store 1.8 per Tech-ish | not found |
| [Safaricom Ziidi](https://safaricom.co.ke/main-mpesa/m-pesa-services/wealth/ziidi) | Broader (savings) | 8-11% annualised (aggregator) | not found | not found |
| [Tala](https://tala.co.ke/) / [Branch](https://branch.co/) | Broader (loans) | Tala 0.3-0.6%/day (aggregator); Branch 6% fee (aggregator) | not found | not found |

15 rows, 14 verified to exist and be in Kenya (Hurupay and Swypt only through one secondary article each). Dropped as unverified: Airtm (no Kenya/M-Pesa source), LemFi, KCB (only a diaspora account turned up), Turaco, Equitel. Kotani Pay appears only as an API/business settlement player in [Techweez](https://techweez.com/2026/07/16/inside-kenya-booming-stablecoin-economy/), so it is not a consumer competitor.

### 2. Price range (convert USD to KES)

Three providers have a percentage from a primary page: Grey 1% (plus $0.50), Payoneer 1.2%-4% (midpoint 2.6%), M-Pesa GlobalPay 3.5% (a spend markup, 2022 notice, not a cash-out). **Lowest 1.0% (Grey), median 2.6%, highest 4.0% (Payoneer upper bound), n = 3.** Too few points to trust. Binance P2P is a different shape (no fee, ~0.6% premium on one day, but promoted ads paid ~4% less). Yellow Card's 2-4% spread appears only on aggregators and is excluded.

### 3. Positioning map

Axes: cost of holding and converting dollars (up is cheaper) against ease from M-Pesa (right is easier).

- **Top right (cheap and M-Pesa native): Grey.** ~1% plus $0.50, fund and withdraw via M-Pesa. Nobody else sits here with evidence.
- **Right, low (easy but dear): M-Pesa GlobalPay.** Everyone has M-Pesa and it takes minutes, but 3.5% and no dollar balance.
- **Top middle (cheap, awkward): Binance P2P.** Low or no fee, M-Pesa route exists, but peer matching and bad ads.
- **Middle: Yellow Card, Swypt.** M-Pesa routes, stablecoin required, cost unverified.
- **Left (no M-Pesa path): Payoneer, Equity USD account, Wise.** Bank-only or from abroad; fees mid to high.
- **Off the map (not dollar holding): Ndovu, Hisa, Ziidi, Tala, Branch.**

### 4. Complaints, ranked

Counts are my tally of the first page of each star filter on Trustpilot (about 40 Grey reviews, 20 Chipper reviews); category labels are approximate. Most Grey reviewers are Nigerian (naira references), so Kenya-specific counts are unknown. Reddit could not be reached.

1. **Frozen or locked accounts and withheld money** (Grey: 8 of ~40; Chipper "withdrawal blocked": 11 of 20, plus 6 fraud claims). Grey: ["they suddenly locked my access to both the account and the card with zero explanation"](https://www.trustpilot.com/review/grey.co?stars=1) (1 star, Nov 24). Chipper: ["2 months i can't withdraw my money"](https://www.trustpilot.com/review/chippercash.com?stars=1) (1 star, Sep 23). Hurupay is also reported to have lockouts and withdrawal glitches ([Tech-ish](https://tech-ish.com/2026/03/19/hurupay-u-s-bank-account-kenyans)). Hisa: "frozen withdrawals" ([Tech-ish](https://tech-ish.com/?p=69572)).
2. **Fees, especially on deposits** (Grey: 10 of ~40, across 1, 2 and 4 stars). Even Grey's happy users complain: ["the one thing I always hoped would improve is the deposit fee... its too much"](https://www.trustpilot.com/review/grey.co?stars=2) (2 stars, Nov 7). ["The fees are extremely high!! You even charge large fees for deposits!!"](https://www.trustpilot.com/review/grey.co?stars=1) (1 star, Nov 21).
3. **Support and delays** (Grey: ~9 of ~40). ["service is slow they reply once a day yet the chat service is supposed to be 24/7"](https://www.trustpilot.com/review/grey.co?stars=1) (1 star, Nov 12). Ndovu: ["Horrible Customer Care"](https://apps.apple.com/ke/app/ndovu-save-and-invest/id1579305298) (1 of 3 reviews read, thin).
4. **Repeated KYC and transaction verification** (Grey: 4 of ~40). ["they blocked the payment and requested a verification for no reason!"](https://www.trustpilot.com/review/grey.co?stars=2) (2 stars, Nov 3). Hisa: verification loops.
5. **App reliability** (Grey: 1 of 8 "but" reviews, thin; Hisa: no update since Sept 2023, ~250 of ~400 Play reviews one-star per [Tech-ish](https://tech-ish.com/?p=69572)). Hisa: ["accepts deposits instantly but makes withdrawals feel like a court petition"](https://tech-ish.com/?p=69572).
6. **Exchange rate not favourable** (Grey: 1 review, thin). ["conversion rates are sometimes not favorable"](https://www.trustpilot.com/review/grey.co?stars=4) (4 stars, Oct 2).

Not found: any review data for M-Pesa GlobalPay, Equity USD, Payoneer-in-Kenya, Yellow Card, Binance P2P (scam anecdotes not read).

### 5. The gap

There is a smaller gap than the board assumed. **Grey already does "fund from M-Pesa, hold USD, withdraw to M-Pesa" at ~1% plus $0.50**, so a dollar wallet is not new. What the evidence shows nobody does well:

- **Trust at the moment of withdrawal.** The loudest complaint across Grey, Chipper, Hurupay and Hisa is money that goes in and does not come out. A Kenyan-regulated, reserve-backed account with predictable KYC and a real support line is the strongest differentiator the evidence supports. It is also the hardest to prove before launch.
- **An all-in price with no deposit fee.** Grey's most repeated fee complaint is the deposit side; DAMP's zero-fee top-up from M-Pesa addresses that exactly, but Grey can change its tariff, and zero price is not a moat (as the board already said).
- **A mass-market frame.** Grey speaks to freelancers and senders abroad. Nothing found markets "save in dollars" to an ordinary salaried Kenyan. This is an assumption: no source here measures that demand. The consumer panel must test it.

If the consumer panel shows ordinary people do not want a dollar balance, there is no gap.

### 6. The threat

**Fastest copier: Grey.** It has the holding, the M-Pesa in and out, cards, and 19.4K Play ratings; it would only need to re-market. **Second: Safaricom.** It has ~35M M-Pesa users ([AllAfrica](https://allafrica.com/stories/202602160025.html)), 316,500 active GlobalPay users and ~$93m processed ([Techtrends](https://techtrendske.co.ke/2026/05/08/m-pesa-globalpay-visa-card-crosses-316000-active-users-in-kenya/)), a Ziidi fund at Sh14.6bn ([Techtrends](https://techtrendske.co.ke/2026/04/01/ziidi-mmf-profit-kenya-784-million)), and an MoU with the ADI Foundation to bring M-Pesa onchain ([Serrari summary of the Jan 2026 deal](https://serrarigroup.com/stablecoin-integration-with-m-pesa-blockchain-meets-mobile-money-in-kenyas-digital-finance-revolution/); the primary release returned 403).

**"What stops M-Pesa or a bank from offering the same dollar wallet?"** Nothing technical. What exists today is a card that spends KES at a 3.5% markup, not a dollar balance, and the ADI sources contain no confirmed dollar wallet. Regulation is the speed bump for everyone: the 2026 VASP Regulations put stablecoin issuers under the CBK, a draft proposes 30% of customer funds in Kenyan bank accounts ([Techweez](https://techweez.com/2026/07/16/inside-kenya-booming-stablecoin-economy/)), and one source said no VASP licences had been issued as of 24 Nov 2026 ([stablecoininsider](https://stablecoininsider.org/usdt-to-kes/)). Banks are already moving: Credit Bank and Anzens are exploring a dollar stablecoin subject to the CBK ([IBS Intelligence](https://ibsintelligence.com/ibsi-news/anzens-credit-bank-partner-up-for-stablecoin-settlement/), via search summary). A licence is a race DAMP shares with larger players, and the CBK and Treasury draft payments policy is also opening stablecoin transfers to regulated firms ([Kenyans.co.ke](https://kenyans.co.ke/news/127490-cbk-treasury-open-door-stablecoin-transfers-under-new-payment-plan)). The honest answer is speed, price and trust before incumbents ship, not a durable secret.

**"Why USD-X rather than USDT/USDC?"** The evidence does not favour USD-X for users. Kenyans already hold USDT and reach it through Binance P2P (largest KES market, no taker fee, ~0.6% premium on one day) and Yellow Card ([Techweez](https://techweez.com/2026/07/16/inside-kenya-booming-stablecoin-economy/), [stablecoininsider](https://stablecoininsider.org/usdt-to-kes/)). No source found suggests a mass-market user cares which token sits behind the balance. Grey sells a plain USD account and does not need a branded token. USD-X is defensible only as the reserve and licensing story (issuer under CBK rules, published reserves), not as something the customer sees. Recommendation from the evidence: show "USD" in the app, keep USD-X invisible, and pitch withdrawal reliability instead.

### Sources not reached

Reddit (blocked for the search tool), Safaricom pages (403: GlobalPay FAQ, Ziidi), TechCabal Swypt and PayPal-in-M-Pesa articles (403), Globenewswire ADI release (403), Google Play pages for Grey (404), Hisa and Grey Apple Kenya listings (404/403), Yellow Card blog (404), Equity tariff PDF (not read). Tala and Branch figures come from aggregators only.

## The buyer panel

**0 buy · 20 pass** (0% buy) out of 20 simulated buyers. Seed 101021, so the same cards can be dealt again.

These are simulated buyers, not customers. Use this to find objections and weak spots, then confirm the big ones with real people before you spend.

### By segment

| group | buyers | buy rate |
| --- | ---: | ---: |
| Salaried lower-middle (teacher, clerk, shop staff), income in KES per month | 7 | 0%  (thin) |
| Informal or hustle earner (boda, mama mboga, casual work), income in KES per month | 7 | 0%  (thin) |
| Receives money from family abroad, income in KES per month | 2 | 0%  (thin) |
| Urban professional or freelancer, income in KES per month | 4 | 0%  (thin) |

### By buying behaviour

| group | buyers | buy rate |
| --- | ---: | ---: |
| Deal and fee watcher | 3 | 0%  (thin) |
| Reads every review | 2 | 0%  (thin) |
| Asks friends first | 2 | 0%  (thin) |
| M-Pesa loyalist | 5 | 0%  (thin) |
| Burned before | 3 | 0%  (thin) |
| Chama saver | 3 | 0%  (thin) |
| Crypto curious | 2 | 0%  (thin) |

### By income

| group | buyers | buy rate |
| --- | ---: | ---: |
| $58,000 and up | 7 | 0%  (thin) |
| $26,000 to $58,000 | 7 | 0%  (thin) |
| under $26,000 | 6 | 0%  (thin) |

### Why they pass

| reason | buyers | in their words |
| --- | ---: | --- |
| trust | 16 | "I can't even use it yet, it's just a waitlist, and my money is gone by the 15th so I don't have dollars or crypto sitting around. M-Pesa already works for me and I'd have to trust a new app with my ID and selfie first." (P001) · "I only use M-Pesa and I have no dollars or crypto, so I don't need this today. It isn't licensed yet and I know someone who lost money on a crypto app, so I'd wait and watch." (P002) |
| need | 2 | "I earn and spend shillings and everything already works on M-Pesa, so I don't see why I'd hold dollars or crypto. It's not even open yet, so I'm not installing another money app for that." (P011) · "I earn and spend shillings, so I have no reason to hold dollars or crypto. I have lost money on an app before, and this isn't even open yet, so I won't put my savings on it." (P020) |
| habit | 1 | "M-Pesa already does everything I need and I'm broke by the 15th anyway, so I have no dollars or crypto to keep. The crypto word makes me nervous and I don't install new money apps." (P015) |
| timing | 1 | "It is not open yet, so there is nothing to buy; I would maybe join the waitlist. I already move shillings to USDT on Binance P2P and M-Pesa works fine, so I would only switch once it is live and proven." (P018) |

### Why they buy

| reason | buyers | in their words |
| --- | ---: | --- |

### What would flip a no

- The licence actually granted, plus people I know using it and getting their KES 100 test withdrawal back in minutes without any extra charge.
- The CBK licence granted, plus a few months of people I know saying their withdrawals to M-Pesa arrived on time.
- Licence granted, plus a few months of good Play Store ratings and reviews from people who withdrew to M-Pesa without trouble.
- Licence granted, plenty of good Play Store reviews, and proof that it pays more than M-Shwari or Ziidi on my shillings.
- A relative or friend I trust tells me they used it, got their money out to M-Pesa on time, and the licence is actually granted.
- If it were just a plain M-Pesa and dollars thing with no crypto, already licensed, and someone I trust at my school was using it and got their money back.
- The CBK licence actually granted, plus people I know telling me they withdrew to M-Pesa without any trouble.
- Seeing the licence granted, then people I know in my chama or SACCO using it for months and withdrawing to M-Pesa without trouble.
- Licence granted, plus two friends telling me they withdrew to M-Pesa fine.
- The CBK licence granted, plus a few months of people I know withdrawing to M-Pesa without trouble.
- If I could pay with it at my usual shops and sending money cost clearly less than M-Pesa, and a neighbour I know had already used it.
- If my chama or people I know already used it for months without losing money, and it was licensed by CBK.

20 buyers gave all four price answers. Run founder-pricing's van_westendorp.py on the answers folder.

## Pricing

v1 priced a 1% conversion fee as the business. The founder corrected the premise: **paying directly in KES, USD or crypto is the core, and conversion is optional.** So the money comes from payments, mostly the merchant side, not from converting. v1 is in [v1/pricing.md](v1/pricing.md).

### 1. The price list

| who | what | price | why |
|---|---|---|---|
| Customer | Hold any currency | free | "Holding should cost nothing" (v1 panel) |
| Customer | Pay a person on DAMP, in any held currency | **free** | The v3 panel's one new switching reason: "sending money cost clearly less than M-Pesa". Internal transfers cost DAMP almost nothing. |
| Customer | Pay a bill or a shop on DAMP | free | The merchant pays (below) |
| Customer | Convert between currencies (optional) | **1%**, shown before confirm | Unchanged. v3 panel acceptable range **0.11%–2.0%**, bargain at a median 0.5% ([pricing-curve.md](pricing-curve.md)) |
| Customer | M-Pesa top-up / withdrawal / pay an M-Pesa number | M-Pesa's own charge, at cost | CFO v1: absorbing it ate the margin |
| Merchant | Receive a payment, in any currency, and keep it | **free up to KES 500 equivalent; 0.5% above; capped at KES 200 equivalent** | Just under Lipa na M-Pesa Buy Goods (free ≤ KES 500, 0.55%, cap KES 200, from 7 Aug 2026; [competitors-v2.md](competitors-v2.md)). DAMP doesn't win on price; it wins on "keep USD or crypto, no cash-out". Above about 1% it would compete with cards instead. |
| Merchant | Convert what was received (optional) | 1% | Same as customers |

### 2. The ladder (merchant side)

| rung | price | for |
|---|---|---|
| Starter | the merchant fee above | any shop with a DAMP QR |
| Business | 0.4%, same cap, plus invoices, scheduled billing, team logins | merchants above KES 1M/month |
| Founding merchants | **0% for 6 months**, then Starter | the first 50 merchants recruited for the pilot (launch.md). True scarcity: the pilot is capped. |

### 3. Opening offers (time-boxed, server-enforced)

- The first round trip is free (built in #74).
- The first USD 100 converted at 0% within a party's first 60 days (built in #74).
- Founding merchants: 0% merchant fee for 6 months (to build with the merchant fee).

### 4. Margin (cfo.md, estimates)

A typical active customer-month earns KES 77.25: KES 45 from merchant fees and KES 32.25 from optional conversion. Free P2P costs about nothing. After variable costs, KES 58.80 (76%) is left. Merchant payments, not conversion, are the bigger line.

### 5. What to test with real buyers

- **Merchant fee:** 0.5% vs 0.3% with founding merchants in the pilot. Measure sign-up and the share of sales taken through DAMP.
- **Free P2P as the headline vs "pay with dollars"** on two waitlist landing pages. v3 suggests free sending moves mass-market buyers and "dollars/crypto" moves holders.

### 6. Price objections (v3, verbatim; research, not ad copy)

- "If I could pay with it at my usual shops and sending money cost clearly less than M-Pesa, and a neighbour I know had already used it." (P011)
- "The 1% conversion fee takes from small savings." (P019; conversion is now optional, which answers this)
- "Proof that it pays more than M-Shwari or Ziidi on my shillings." Interest is still the competing "price" for savers.

## The offer

Premise (founder, 2026-12-09): customers pay directly in KES, USD or crypto. Conversion is a feature, not a step. The v1/v2 offer ("The Get-It-Back Dollar Account") is in [v1/offer.md](v1/offer.md). Evidence: [panel v3](panel/results.md), [panel v2](panel-v2/results.md), [competitors-v2](competitors-v2.md), [board v2](board.md).

### 1. What v3 added to the problem list

v3 kept the trust problems from v1/v2 (licence, stuck withdrawals, "crypto is a scam", data safety, no reviews) and added:

19. "Sending money should cost less than M-Pesa." (P011: the one new switching reason)
20. "It has to work at my usual shops." (P011): the two-sided cold start every board member raised
21. "A plain M-Pesa and dollars thing with no crypto." (P006, P015): the word "crypto" alone loses mass-market buyers
22. "Not open yet, nothing to buy." (P018, the v2 buyer): every pre-licence pitch hits this wall

### 2. New solutions, scored (value 1–5 / cost 1–5)

| solution | kills | value | cost | keep? |
|---|---|---|---|---|
| Free person-to-person sends in any currency | 19 | 5 | 1 (internal transfer) | yes, the headline for the mass market |
| Pay directly from the wallet that matches the payee; conversion only if you choose it | 20, and the fee objection (P019) | 4 | 2 (UX change) | yes |
| Merchants keep what they receive (KES, USD or stablecoin), with a per-currency balance | 20 (merchant side) | 4 | 3 (multi-currency merchant settlement) | yes; it's the gap competitors-v2 found |
| Founding-merchant pilot: 50 merchants in one area, 0% fee for 6 months | 20 | 5 | 3 (field sales) | yes |
| Two front doors: "Shillings & dollars" by default; crypto shown to people who choose it | 21 | 4 | 1 (copy + a preference) | yes |
| Use a licensed third-party stablecoin (USDT/USDC) rather than issuing USD-X at launch | trust, capital | 4 | 2 | yes, recommended (KES 300M issuer capital, cfo.md) |
| Waitlist + licence-first (built #73) | 22 | 5 | 1 | keep, but measure waitlist joins, not buys |

### 3. The stack

- **Core:** *Pay with what you hold.* Shillings, dollars or crypto, straight to people, shops and bills, with no cashing out first.
- **Bonus 1:** sending to anyone on DAMP is free, in any currency.
- **Bonus 2:** shops on DAMP keep what you pay them, so a shop can be paid in dollars and keep dollars.
- **Bonus 3 (kept):** the withdrawal promise (30 minutes or KES 100), a free first round trip, a daily public reserves page, and a human on the phone.
- **Urgency (true):** founding-merchant places are capped at 50; the first USD 100 converts free in a customer's first 60 days.
- **Name:** "Pay with what you hold."

### 4. Value equation (v2 → v3)

| element | v2 | v3 | moved by |
|---|---|---|---|
| Dream outcome | 5 | 6 | pay anywhere, send free |
| Perceived likelihood | 4 | 4 | unchanged until the licence and real merchants exist |
| Time to result | 6 | 6 | — |
| Effort | 5 | 6 | no conversion step; pay from the matching wallet |

### 5. Re-test

- **v3 panel: 0 buy · 20 pass** (v1 0/20, v2 1/20). The v2 buyer moved to "timing: not open yet".
- **No fourth simulated run.** Three runs show any pre-licence pitch scores near zero, because most buyers named the licence and people they know withdrawing as what would change their mind. The next test must be real: a waitlist conversion rate and a merchant pilot (launch.md).
- **What v3 did reveal:** free sending and "works at my usual shops" are the mass-market levers, and "crypto" must not lead.

## The numbers

**The premise changed:** paying directly in KES, USD or crypto is the core, and conversion is optional. The unit is now **one active customer-month**: 6 merchant payments averaging KES 1,500, 4 free person-to-person sends, and 0.5 optional conversions of KES 6,450. "Per day" volume is active customers ÷ 30, so the plan of 2,000/day means 60,000 active customers. Every input is an **estimate** ([cfo-sources.md](cfo-sources.md)); this is the shape, not a forecast, and not financial, tax or legal advice. Amounts are KES (the tool prints `$`). v1 is in [v1/cfo.md](v1/cfo.md).

- **The margin:** KES 77.25 revenue per active customer-month (merchant fees 45, optional conversion 32.25) leaves **KES 58.80 (76%)**. Break-even is about **51,000 active customers** (1,701/day). The margin at plan (60,000) is **+11%**.
- **The line to watch: merchant payments per customer.** They are the biggest revenue line, and the business only works if customers actually pay shops through DAMP.
  - With no conversions at all (pure payments), break-even rises to about **113,000 customers** (3,767/day) and the margin at plan is -52%. Conversion is optional for the customer but still material to the P&L.
  - Merchant fee at 0.3% instead of 0.5%: break-even about **73,500 customers**, margin at plan -16%.
  - Half the planned volume: margin -53%.
- **Cash:** year 1 operations lose **about KES 25.4M**, and **about KES 35.9M** is needed before payback. That excludes regulatory capital, which is unknown. Competitors-v2 reports KES 300M capital for **stablecoin issuers** under the 2026 VASP regulations, so issuing USD-X under DAMP's own licence may be out of reach. Using a licensed third-party stablecoin (USDT/USDC) or a partner issuer avoids that line.
- **Three ways to improve:**
  1. Keep merchant fees at 0.5% (0.3% costs about 22,500 extra break-even customers).
  2. Grow merchant payments per customer. Each extra KES 1,500 shop payment a month adds KES 7.50 per customer, by arithmetic on the inputs.
  3. Earn on the float (reserve yield), which isn't modelled because the rate and licence rules are unknown.
- **Board money conditions:** "disclosed runway and budget" is **not met** (founder action). Pricing is now on the payment, as the v2 board recommended.

---

## Unit economics: DAMP v2: pay with what you hold (all figures KES; ESTIMATES unless cfo-sources.md says otherwise)

Every number below comes from the input file. Nothing is looked up or guessed.

### One active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-months

| line | per active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-months |
| --- | ---: |
| Price | $77.25 |
| FX hedging on conversions ~0.2% of converted (estimate) | -$6.45 |
| Withdrawal promise payouts (estimate) | -$2.00 |
| Per-customer KYC/SMS/support amortised (estimate) | -$10.00 |
| **Contribution** (what each active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-months leaves to pay the fixed costs) | **$58.80** (76%) |

### The margin that matters

Fixed costs: $3,000,000 a month (Team: 4 engineers, 1 compliance officer, 2 support (estimate) $2,500,000, Cloud, KYC vendor minimums, SMS (estimate) $250,000, Monthly reserve attestation + legal retainer (estimate) $250,000).

- **Break-even: 1,701 active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-monthss a day.** Below that you lose money every month.
- **Profit margin at your plan** (2,000 a day): **11%** of every sale, after every cost.
- Capacity: 1000000 a day.

### Year 1, month by month

| month | active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-monthss a day | revenue | profit | cumulative (after $10,000,000 startup) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 10 | $23,175 | -$2,982,360 | -$12,982,360 |
| 2 | 27 | $61,808 | -$2,952,954 | -$15,935,314 |
| 3 | 50 | $115,875 | -$2,911,800 | -$18,847,114 |
| 4 | 83 | $193,117 | -$2,853,006 | -$21,700,120 |
| 5 | 133 | $308,992 | -$2,764,806 | -$24,464,926 |
| 6 | 200 | $463,500 | -$2,647,200 | -$27,112,126 |
| 7 | 300 | $695,250 | -$2,470,800 | -$29,582,926 |
| 8 | 433 | $1,004,242 | -$2,235,606 | -$31,818,532 |
| 9 | 600 | $1,390,500 | -$1,941,600 | -$33,760,132 |
| 10 | 867 | $2,008,508 | -$1,471,194 | -$35,231,326 |
| 11 | 1,333 | $3,089,992 | -$648,006 | -$35,879,332 |
| 12 | 2,000 | $4,635,000 | $528,000 | -$35,351,332 |

- **Year 1 operating profit: -$25,351,332** on $13,989,960 of revenue.
- After the $10,000,000 startup spend: -$35,351,332.
- Startup money earned back: not within year 1.
- Cash you need before it pays for itself: **$35,879,332**.

### What if

| scenario | margin at plan | break-even a day | year 1 profit |
| --- | ---: | ---: | ---: |
| Base plan | 11% | 1,701 | -$25,351,332 |
| Price -10% | 2% | 1,958 | -$26,750,328 |
| Volume -20% | -5% | 1,701 | -$27,481,065 |
| Unit costs +15% | 8% | 1,785 | -$25,852,525 |

### Red flags

- Year 1 loses money on operations (-$25,351,332).
- The startup spend is not earned back within year 1.

## Marketing

> v2 (2026-12-09): the premise changed to paying directly in KES, USD or crypto. Positioning, channels and hooks below replace v1's where they differ. v1 is in [v1/marketing.md](v1/marketing.md).

### Positioning v2

1. **(Recommended, two doors)**
   - **Mass market:** For Kenyans who send money every week, DAMP sends to anyone on DAMP free, in shillings or dollars, and pays shops and bills from the same balance, unlike M-Pesa's send charges.
   - **Holders:** For Kenyans who already hold dollars or USDT, DAMP lets you spend them at shops and bills without cashing out first, and shops keep what you pay.
   - *Evidence:* v3 P011 ("sending money cost clearly less than M-Pesa"). The v2 buyer (P018) held USDT. P006 and P015 reject a crypto-first pitch.
2. Single message "pay with crypto anywhere". *Rejected:* "crypto" loses the mass market (v3), and merchant coverage starts tiny.

### Channels v2 (add to v1's three)

| channel | why | cost | worked if |
|---|---|---|---|
| **Founding-merchant field sales in one area** (e.g. one Nairobi neighbourhood market) | the two-sided start needs density, so shops come first | 2 field agents (estimate) | 50 merchants live and 30% of their customers paying via DAMP by week 8 |
| **Merchant-led referral:** the shop offers "pay with DAMP" at the till | the shop vouches, which answers "someone I know" | free sends + founding 0% | 20% of new customers from merchant QR |

### Hooks v2

1. "Send to anyone on DAMP. Free."
2. "Pay the shop in dollars. They keep dollars."
3. "Spend your USDT at the shop. No P2P."
4. "Shillings, dollars, crypto. One balance. Pay with any."
5. "No conversion unless you want one."

---

## Marketing: DAMP

Evidence: [panel v2](panel/results.md), [offer](offer.md), [competitors](competitors.md), [pricing](pricing.md), [cfo](cfo.md). Panel quotes below are research, never ad copy.

### 1. Positioning

1. **(Recommended)** For Kenyans who already buy dollars or USDT, who are tired of P2P spreads, scams and money that won't come back out, DAMP is the CBK-licensed dollar account that always gets your money back to M-Pesa in minutes, unlike Binance P2P or apps that freeze withdrawals.
   *Evidence:* the only v2 buyer (P018): "I already buy USDT on Binance P2P and the spreads and scam risk annoy me." Withdrawal freezes are the #1 complaint about Grey and Chipper.
2. For freelancers paid in dollars, DAMP is the dollar account that cashes out to M-Pesa at 1% with no deposit fee, unlike Grey. *Evidence:* Grey's most repeated fee complaint is deposits.
3. For everyday savers, DAMP keeps savings safe from the falling shilling. *Rejected for launch:* 5 of 20 buyers said they have no dollars to hold ("broke by the 15th").

### 2. Channels (start with three)

| channel | why it fits | rough cost | worked if |
|---|---|---|---|
| **Crypto/forex Telegram, WhatsApp and X communities in Kenya** | where USDT P2P buyers already are | time + creator fees (estimate KES 10–30k per post) | waitlist sign-ups with that UTM ≥ 100/week |
| **Freelancer communities** (Upwork/Fiverr Kenya groups, tech meetups) | paid in USD, cash out to M-Pesa | low; talks and posts | 20% of attendees join the waitlist |
| **Referral: "bring someone who got their money out"** | trust spreads person to person (every panel no asked for a friend's proof) | KES 100 credit each side after the referee's first withdrawal | referred users ≥ 30% of new users by week 4 |

**Not doing yet:** TV/radio and mass Facebook ads (mass-market need isn't proven, and CAC would burn cash), and chama partnerships (strong later; needs group accounts).

### 3. The 30-day campaign (L = launch day, which happens only after the licence)

| day | channel | message |
|---|---|---|
| L-14 | X/Telegram | "We're opening a dollar account that always pays back to M-Pesa. Licence first, then doors. Waitlist." |
| L-12 | Blog + X | Public reserves page goes live (even at zero): "Here's where the dollars will sit." |
| L-10 | Freelancer groups | Talk: "Getting paid in dollars without losing 4% to cash-out." |
| L-7 | Telegram | Explain the withdrawal promise: 30 minutes or fee back + KES 100. |
| L-5 | X | "How we keep your dollars": reserves, the bank, the daily balance. |
| L-3 | WhatsApp broadcast (waitlist) | "Your free first round trip is ready on launch day." |
| L-1 | All | The licence is announced, with a link to the CBK's public list. |
| L | All | Doors open. "Try it with KES 100. Watch it come back." |
| L+1 → L+7 | Telegram/X | Daily: reserve balance screenshot + median withdrawal time. |
| L+3 | Referral | Referral credit opens. |
| L+7 | Blog | Week-1 numbers: withdrawals made, median minutes, promise payouts (honest). |
| L+10 | Freelancer groups | Guide: receive from abroad → hold USD → cash out. |
| L+14 | X | Reminder: the first-$100-free launch window ends at L+60. |
| L+16 | All | Behind the scenes: how a withdrawal is reconciled. |

Quiet days: post the reserves balance and median withdrawal time. That is the trust content.

**Ten hooks** (each answers a panel objection):
1. "Your money came in. Watch it go out." (stuck money)
2. "Licensed first. Opened second." (licence)
3. "See the dollars. Every day." (crypto scam fear)
4. "Thirty minutes to M-Pesa, or we pay you KES 100." (withdrawal)
5. "Try it with KES 100. It costs nothing." (no reviews)
6. "One fee: 1%. Shown before you confirm." (fees)
7. "Stop paying the P2P spread." (Binance users)
8. "Paid in dollars? Keep them that way." (freelancers)
9. "We check your ID once. Not every week." (repeat KYC)
10. "A Kenyan on the phone, 7am to 10pm." (support)

### 4. Budget and numbers

- **Launch budget:** KES 1.5M (from numbers.json, estimate): 50% community creators, 30% referral credits, 20% events and guides.
- **Most you can pay to win a customer:** contribution per conversion is KES 49.50 (scenario b in cfo.md) × the panel's 2.0 conversions in the first month = KES 99 in month 1. Over 12 months at an assumed 2 conversions/month it is about KES 1,188. Keep CAC under KES 600 (half the 12-month value) until retention is measured.
- **Watch weekly:**
  1. Waitlist → first round trip completed (act if below 25%).
  2. Median withdrawal time (act if above 10 minutes; the promise breaks at 30).
  3. Repeat converters by week 4 (act if below 20%).

## Brand

The product already has a name (DAMP), a logo (Interlock) and a palette in code. This keeps them and fixes the promise and voice to match the new positioning in [marketing.md](marketing.md).

### Name

**Keep DAMP.** It's built into the code, the domain plan and the theme. Risks:
- In English, "damp" means slightly wet, which suggests nothing about money. That is neutral to weak.
- It has no meaning in Swahili, so it carries no negative there.

Alternatives, only if the trademark check fails: **Rudi** (Swahili "return", which says "get it back"), **Shilingi Dollar**, **Kurudi**, **Dola**. Run these checks yourself; a public search is not clearance:
- Kenya trademark register (KIPI, kipi.go.ke): classes **36** (financial services) and **9** (apps).
- Domains: damp.co.ke, damp.app. Check them; don't assume.
- Handles on X, Instagram, TikTok and Telegram.
- Avoid confusion with Grey, Chipper, Hisa and Ndovu (see competitors.md). None is close to DAMP.

### Promise, tagline, voice

- **Promise (v2):** *Pay with what you hold.* Shillings, dollars or crypto, straight to people, shops and bills. *(v1 was "Your money always comes back to M-Pesa". That line stays as the withdrawal promise.)*
- **Taglines (v2):** "Pay with what you hold." · "Send free. Pay anywhere on DAMP." · "Your dollars, spent here."
- **Taglines (v1):** "Dollars you can always get back." · "Watch it come back." · "Licensed. Reserved. Returnable."
- **Voice:**
  - **Plain.** Do: "1% to convert." Don't: "competitive FX pricing".
  - **Accountable.** Do: "If it's late, we pay you." Don't: "we strive to process promptly".
  - **Kenyan.** Do: shillings, M-Pesa, chama. Don't: "fiat on-ramp", "stablecoin", "USD-X". **v2:** don't lead with "crypto" to the mass market (v3 panel); say "dollars". Show crypto to people who opt in.
- **Before → after** (from pitch v1): "your money is held in US dollars, backed one-to-one by reserves we publish every month" → "We hold your dollars at a licensed Kenyan bank. Check the balance any day."

### The look (keep the existing system)

- **Colour:**
  - Navy #0E2463 for surfaces and the trust anchor (white text passes AA).
  - Action blue #1463D6 for buttons (white text passes AA).
  - Cyan #1FD3E6 as an accent only, never as a text background with white (fails AA; use navy text on cyan).
- **Type:** Plus Jakarta Sans (display and text) and JetBrains Mono (amounts), both free from Google Fonts.
- **Logo:** keep Interlock. It must read at 32px as an app icon.
- **First five touchpoints:**
  1. The landing page leads with the promise, the licence status and a link to the reserves page.
  2. The sign-up screen says "ID checked once" with a time estimate.
  3. The first withdrawal receipt shows the minutes taken.
  4. The first post is the empty reserves page: "this is where your dollars will be".
  5. The reply to the first complaint names a person, says what happened and when it is fixed, and the promise payout is applied without being asked.

## Operations

Rules and requirements differ and change. Confirm every licensing item with the regulator or a Kenyan fintech lawyer. This is not legal advice. Supplier prices below are "quote needed" unless linked; none has been obtained, so numbers.json stays an estimate.

### 1. The daily cycle (C = the customer sees it)

1. **06:00** Reconciliation run: ledger vs bank (trust account), M-Pesa paybill and B2C statements, and on-chain USD-X supply (already built: reconciliation jobs, breaks surfaced in the Ops Console).
2. **06:30** Publish yesterday's reserve balance to the public reserves page. **(C)**
3. **07:00–22:00** Support line and WhatsApp open. **(C)**
4. **All day** Top-ups (C2B callback → ledger credit), conversions (pricing quote → atomic FX), withdrawals (B2C → callback → settle). **(C)**
5. **All day** Withdrawal monitor: any B2C older than 20 minutes is escalated, and at 30 minutes the promise payout is applied automatically. **(C)**
6. **All day** KYC review queue and compliance alerts (Ops Console).
7. **17:00** Treasury: FX position vs limits, rebalance to the bank if exposure is breached (already built: exposure limits, rebalances).
8. **Weekly** Liquidity check: is the M-Pesa B2C float large enough for 2× the peak day's withdrawals? Top it up from the trust account.

### 2. Suppliers (quotes needed)

| input | candidates | to get |
|---|---|---|
| M-Pesa C2B paybill + B2C | Safaricom Daraja (the only M-Pesa supplier) | business tariff, B2C float terms, settlement times |
| Trust / reserve bank account (KES + USD) | Kenyan banks with custody for payment firms (shortlist with counsel) | account terms, interest on balances, T-bill access |
| KYC (ID + selfie, IPRS check) | Smile ID, Metamap, IPRS via a licensed aggregator | per-check price, minimums |
| FX liquidity | the reserve bank's treasury desk; a second bank as backup | spread for USD/KES in the sizes needed |
| Reserve attestation | a Kenyan audit firm | monthly agreed-upon-procedures fee |
| Security audit / pen test | a regional or international firm | fixed-fee quote |

### 3. People (first month vs plan)

| role | month 1 | at plan (3,000/day) |
|---|---|---|
| Engineering (on-call rota) | 4 | 4 |
| Compliance / MLRO (required) | 1 | 1 |
| Support, 07:00–22:00 in 2 shifts | 2 | 4 |
| Treasury / finance ops | the founder | 1 |

Pay is an estimate (numbers.json). Kenyan statutory deductions (NSSF, SHIF, housing levy) go to the accountant.

### 4. SOPs (one page each, to write in full before the soft launch)

1. **Morning reconciliation:** run, read breaks, never publish reserves with an open break, escalate to the MLRO.
2. **A withdrawal is late:** check B2C status → re-query Daraja → if failed, re-send with the same reference (idempotent) → apply the KES 100 promise payout at 30 minutes → tell the customer the minutes and the fix.
3. **A complaint:** a named person, an acknowledgement within 15 minutes, a written outcome within 24 hours, logged as a support ticket (built).
4. **KYC hold:** tell the customer the exact document needed, a decision within 4 working hours, and check once (never re-ask for a passed check).
5. **End of day:** treasury position, float levels, open tickets handed over.

### 5. Tools

Already built: ledger, Ops Console (KYC, compliance, reconciliation, treasury, support), notifications, audit trail. To buy: Daraja (Safaricom), a KYC vendor, a cloud host (quote), WhatsApp Business API via a provider (quote), bookkeeping (Xero or QuickBooks, published pricing on their sites).

### 6. Licences and registration (confirm each)

- **Company registration and KRA PIN:** Business Registration Service (brs.go.ke), KRA (kra.go.ke).
- **Holding customer money:** a CBK authorisation (payment service provider or e-money; counsel to confirm which) under the National Payment System Act. Confirm at centralbank.go.ke.
- **Issuing USD-X:** the VASP regulations (competitors.md: issuers fall under the CBK, and no VASP licences had been issued as of 24 Nov 2026 per one source). **Decision recommended:** launch the dollar account as a licensed e-money/PSP balance held in USD at a bank, and keep USD-X as an internal settlement rail until a VASP licence exists.
- **Data protection:** register as a data controller/processor with the ODPC (odpc.go.ke).
- **AML/CFT:** register with the Financial Reporting Centre (frc.go.ke), appoint an MLRO.
- **Lending, insurance, investments:** separate regimes (CBK digital credit provider, IRA, CMA). **All stay switched off** until each is licensed.
- **Insurance for the business:** cyber and crime/fidelity cover (quote).

### 6b. v2 licensing note (pay with crypto)

Paying in crypto means DAMP provides wallets and processes payments in virtual assets. Under the VASP Act 2025 and the VASP Regulations 2026 (gazetted 22 July 2026), those are licensed activities under the CBK. Crypto isn't legal tender, but no ban on merchants accepting it was found ([competitors-v2.md](competitors-v2.md)). Stablecoin issuers reportedly need KES 300M capital, which is why launch should use a licensed third-party stablecoin rather than issuing USD-X. Confirm all of this with counsel; this is not legal advice.

### 7. Risk register

| risk | likelihood | impact | plan |
|---|---|---|---|
| Licence delayed | high | stops launch | waitlist and partner-bank route in parallel; nothing goes live before it |
| M-Pesa B2C outage | medium | promise payouts, trust | float alerts, status banner, automatic promise payout |
| B2C float runs dry | medium | late withdrawals | weekly 2× peak check, automatic alert at 50% |
| Reconciliation break | medium | reserves page can't publish | never publish with an open break; MLRO escalation |
| Fraud / account takeover | medium | losses, reputation | KYC, device binding, withdrawal limits for new accounts |
| FX swing on an open position | medium | loss | exposure limits (built), daily rebalance |
| Bank partner exits | low | existential | second bank relationship |
| A key engineer leaves | medium | slows fixes | runbooks, on-call rota |
| Bad viral review | medium | trust | public incident note within 24 hours, honest numbers |
| Regulator rules USD balances out | low–medium | product change | KES-only fallback; USD stays on the roadmap |
| VASP licence for crypto custody delayed | high | crypto payments can't launch | launch KES + USD first with the `crypto` flag off; turn it on when licensed |
| Merchants won't keep foreign currency | medium | the merchant-side gap disappears | merchant pilot test before building more; fall back to free sending + bills |

## Launch plan

> v2 (2026-12-09): the premise is pay-with-what-you-hold, so launch needs both sides. Everything in v1 below still applies (licence-first, waitlist test, countdown, run sheet). These changes come first. v1 is in [v1/launch.md](v1/launch.md).

### Test before you spend (v2)

1. **Waitlist test (unchanged):** 500 sign-ups in 4 weeks. Now A/B the two doors (free sending vs spend-your-dollars) and record which door converts.
2. **Merchant pilot (new, no licence needed for the conversations):** walk one market area and ask 100 merchants: would you accept DAMP payments in KES, USD or stablecoin and keep what you receive, at 0% for 6 months, then 0.5%?
   - **Success line, written now:** ≥ 30 commit in writing, and ≥ 10 say they would keep USD/stablecoin rather than convert.
   - If fewer than 10 want to keep foreign currency, the "merchants keep what they receive" gap isn't real; fall back to free sending plus bills.

### Countdown changes

| when | task | owner |
|---|---|---|
| Now → W+4 | Merchant pilot conversations (100) in one area | founder + 1 field agent |
| W+2 → W+8 | **CRITICAL:** licence route must cover e-money (KES/USD) **and** the VASP side for crypto custody; decide third-party stablecoin vs USD-X issuance (KES 300M issuer capital reported) | counsel |
| L-4 weeks | Closed beta = 50 waitlist customers **and** the committed merchants in the same area, so both sides exist on day one | all |

### First 30 days (added)

| number | target | trigger |
|---|---|---|
| Merchant payments per active customer per month | ≥ 6 (cfo.md assumption) | < 3: the payments thesis is weak; lean on free sending + bills |
| Share of merchant receipts kept in USD/stablecoin | measure | ~0%: drop the multi-currency merchant pitch |

---

## Launch: DAMP

The target date depends on the CBK licence, which has no date. The countdown is therefore relative: **L = the week after authorisation.** Nothing takes customer money before L.

### 1. Test before you spend: the waitlist page (starts now, no licence needed)

- **Test:** a landing page with the promise, the 1% price, the withdrawal promise, the licence-first statement and a "join the waitlist" button. Channels are the three in marketing.md.
- **Success line (written before running):** **500 waitlist sign-ups in 4 weeks, with ≥ 40% from the crypto/freelancer channels, and ≥ 30% of sign-ups answering "I already hold or buy dollars".**
- **Compare with the panel:** the panel's 5% buy rate is an upper bound. If fewer than 200 sign up, go back to `/founder-offer` and test positioning 2 (freelancers) instead.
- **A/B:** 0.75% vs 1.25% (pricing.md), split on the landing page.

### 2. Countdown

| when | track | task | owner |
|---|---|---|---|
| Now → W+2 | Legal | Engage fintech counsel; confirm the licence route (PSP/e-money; VASP later) | founder |
| Now → W+2 | Marketing | Waitlist page live; reserves page live (zero balance) | eng |
| W+2 → W+8 | Legal | **CRITICAL:** licence application filed; ODPC and FRC registration; MLRO appointed | founder + MLRO |
| W+2 → W+8 | Money | **CRITICAL:** trust bank account (KES + USD); Daraja production paybill + B2C | founder |
| W+2 → W+12 | Build | Launch-scope release: dollar account only (non-launch modules off); M-Pesa end-to-end live test with staff money | eng |
| W+8 → W+12 | Security | Pen test and fixes | eng + vendor |
| L-6 weeks | Team | Hire 2 support staff; train on the SOPs (ops.md) | founder |
| L-4 weeks | Soft launch | **Closed beta:** 50 people from the waitlist, real money, KES limits; measure stalls from sign-up to first withdrawal | all |
| L-14 days | Marketing | 30-day calendar starts (marketing.md) | marketing |
| L | Launch | Doors open to the waitlist in batches of 500/day | all |

**Critical path:** licence → trust account → Daraja production → closed beta → L.

### 3. Launch-day run sheet

- **06:00** Reconciliation clean; reserves page updated.
- **07:00** Support online (2 people); eng on-call (2).
- **08:00** First 500 invites (WhatsApp + email).
- **Every hour** Dashboard check: sign-ups, KYC pass rate, first round trips, median withdrawal minutes, B2C float level.
- **If B2C fails:** status banner, promise payouts applied automatically, X/Telegram post within 15 minutes.
- **20:00** Day-1 numbers posted publicly (honest).
- **22:00** Support handover; next day's batch confirmed only if median withdrawal is under 10 minutes.

### 4. First 30 days

| number | target | trigger to change |
|---|---|---|
| Invite → first round trip completed | ≥ 25% | < 15%: fix onboarding/KYC before more invites |
| Median withdrawal time | < 5 min | > 10 min: pause invites |
| Promise payouts | < 2% of withdrawals | > 5%: float/rail problem; pause |
| Conversions/day vs break-even (2,021 in scenario b) | trending up | flat for 2 weeks: revisit positioning |
| Week-4 repeat converters | ≥ 20% | < 10%: the need isn't there; go back to /founder-consumer with real users |

**Reviews:**
- **Day 7:** Where do people stall? Is the promise holding?
- **Day 14:** Which channel brings people who convert, not just sign up?
- **Day 30:** Is there a repeat habit? Is it time to open the next module (business accounts or chama groups)?

_The panel is simulated buyers and the numbers are projections from your inputs. Confirm demand with real customers and costs with real quotes before you spend. Not financial, legal or tax advice._
