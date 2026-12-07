# Competitors: DAMP "save in dollars, spend in shillings"

Research date: 2026-12-07. Public sources only. Wedge tested: top up from M-Pesa, hold USD, cash out in KES to M-Pesa, get paid in any currency. Raw rows: [competitors.csv](competitors.csv). Anything not found is blank or "not found".

## 1. Table (most direct first)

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

## 2. Price range (convert USD to KES)

Three providers have a percentage from a primary page: Grey 1% (plus $0.50), Payoneer 1.2%-4% (midpoint 2.6%), M-Pesa GlobalPay 3.5% (a spend markup, 2022 notice, not a cash-out). **Lowest 1.0% (Grey), median 2.6%, highest 4.0% (Payoneer upper bound), n = 3.** Too few points to trust. Binance P2P is a different shape (no fee, ~0.6% premium on one day, but promoted ads paid ~4% less). Yellow Card's 2-4% spread appears only on aggregators and is excluded.

## 3. Positioning map

Axes: cost of holding and converting dollars (up is cheaper) against ease from M-Pesa (right is easier).

- **Top right (cheap and M-Pesa native): Grey.** ~1% plus $0.50, fund and withdraw via M-Pesa. Nobody else sits here with evidence.
- **Right, low (easy but dear): M-Pesa GlobalPay.** Everyone has M-Pesa and it takes minutes, but 3.5% and no dollar balance.
- **Top middle (cheap, awkward): Binance P2P.** Low or no fee, M-Pesa route exists, but peer matching and bad ads.
- **Middle: Yellow Card, Swypt.** M-Pesa routes, stablecoin required, cost unverified.
- **Left (no M-Pesa path): Payoneer, Equity USD account, Wise.** Bank-only or from abroad; fees mid to high.
- **Off the map (not dollar holding): Ndovu, Hisa, Ziidi, Tala, Branch.**

## 4. Complaints, ranked

Counts are my tally of the first page of each star filter on Trustpilot (about 40 Grey reviews, 20 Chipper reviews); category labels are approximate. Most Grey reviewers are Nigerian (naira references), so Kenya-specific counts are unknown. Reddit could not be reached.

1. **Frozen or locked accounts and withheld money** (Grey: 8 of ~40; Chipper "withdrawal blocked": 11 of 20, plus 6 fraud claims). Grey: ["they suddenly locked my access to both the account and the card with zero explanation"](https://www.trustpilot.com/review/grey.co?stars=1) (1 star, Nov 24). Chipper: ["2 months i can't withdraw my money"](https://www.trustpilot.com/review/chippercash.com?stars=1) (1 star, Sep 23). Hurupay is also reported to have lockouts and withdrawal glitches ([Tech-ish](https://tech-ish.com/2026/03/19/hurupay-u-s-bank-account-kenyans)). Hisa: "frozen withdrawals" ([Tech-ish](https://tech-ish.com/?p=69572)).
2. **Fees, especially on deposits** (Grey: 10 of ~40, across 1, 2 and 4 stars). Even Grey's happy users complain: ["the one thing I always hoped would improve is the deposit fee... its too much"](https://www.trustpilot.com/review/grey.co?stars=2) (2 stars, Nov 7). ["The fees are extremely high!! You even charge large fees for deposits!!"](https://www.trustpilot.com/review/grey.co?stars=1) (1 star, Nov 21).
3. **Support and delays** (Grey: ~9 of ~40). ["service is slow they reply once a day yet the chat service is supposed to be 24/7"](https://www.trustpilot.com/review/grey.co?stars=1) (1 star, Nov 12). Ndovu: ["Horrible Customer Care"](https://apps.apple.com/ke/app/ndovu-save-and-invest/id1579305298) (1 of 3 reviews read, thin).
4. **Repeated KYC and transaction verification** (Grey: 4 of ~40). ["they blocked the payment and requested a verification for no reason!"](https://www.trustpilot.com/review/grey.co?stars=2) (2 stars, Nov 3). Hisa: verification loops.
5. **App reliability** (Grey: 1 of 8 "but" reviews, thin; Hisa: no update since Sept 2023, ~250 of ~400 Play reviews one-star per [Tech-ish](https://tech-ish.com/?p=69572)). Hisa: ["accepts deposits instantly but makes withdrawals feel like a court petition"](https://tech-ish.com/?p=69572).
6. **Exchange rate not favourable** (Grey: 1 review, thin). ["conversion rates are sometimes not favorable"](https://www.trustpilot.com/review/grey.co?stars=4) (4 stars, Oct 2).

Not found: any review data for M-Pesa GlobalPay, Equity USD, Payoneer-in-Kenya, Yellow Card, Binance P2P (scam anecdotes not read).

## 5. The gap

There is a smaller gap than the board assumed. **Grey already does "fund from M-Pesa, hold USD, withdraw to M-Pesa" at ~1% plus $0.50**, so a dollar wallet is not new. What the evidence shows nobody does well:

- **Trust at the moment of withdrawal.** The loudest complaint across Grey, Chipper, Hurupay and Hisa is money that goes in and does not come out. A Kenyan-regulated, reserve-backed account with predictable KYC and a real support line is the strongest differentiator the evidence supports. It is also the hardest to prove before launch.
- **An all-in price with no deposit fee.** Grey's most repeated fee complaint is the deposit side; DAMP's zero-fee top-up from M-Pesa addresses that exactly, but Grey can change its tariff, and zero price is not a moat (as the board already said).
- **A mass-market frame.** Grey speaks to freelancers and senders abroad. Nothing found markets "save in dollars" to an ordinary salaried Kenyan. This is an assumption: no source here measures that demand. The consumer panel must test it.

If the consumer panel shows ordinary people do not want a dollar balance, there is no gap.

## 6. The threat

**Fastest copier: Grey.** It has the holding, the M-Pesa in and out, cards, and 19.4K Play ratings; it would only need to re-market. **Second: Safaricom.** It has ~35M M-Pesa users ([AllAfrica](https://allafrica.com/stories/202602160025.html)), 316,500 active GlobalPay users and ~$93m processed ([Techtrends](https://techtrendske.co.ke/2026/05/08/m-pesa-globalpay-visa-card-crosses-316000-active-users-in-kenya/)), a Ziidi fund at Sh14.6bn ([Techtrends](https://techtrendske.co.ke/2026/04/01/ziidi-mmf-profit-kenya-784-million)), and an MoU with the ADI Foundation to bring M-Pesa onchain ([Serrari summary of the Jan 2026 deal](https://serrarigroup.com/stablecoin-integration-with-m-pesa-blockchain-meets-mobile-money-in-kenyas-digital-finance-revolution/); the primary release returned 403).

**"What stops M-Pesa or a bank from offering the same dollar wallet?"** Nothing technical. What exists today is a card that spends KES at a 3.5% markup, not a dollar balance, and the ADI sources contain no confirmed dollar wallet. Regulation is the speed bump for everyone: the 2026 VASP Regulations put stablecoin issuers under the CBK, a draft proposes 30% of customer funds in Kenyan bank accounts ([Techweez](https://techweez.com/2026/07/16/inside-kenya-booming-stablecoin-economy/)), and one source said no VASP licences had been issued as of 24 Nov 2026 ([stablecoininsider](https://stablecoininsider.org/usdt-to-kes/)). Banks are already moving: Credit Bank and Anzens are exploring a dollar stablecoin subject to the CBK ([IBS Intelligence](https://ibsintelligence.com/ibsi-news/anzens-credit-bank-partner-up-for-stablecoin-settlement/), via search summary). A licence is a race DAMP shares with larger players, and the CBK and Treasury draft payments policy is also opening stablecoin transfers to regulated firms ([Kenyans.co.ke](https://kenyans.co.ke/news/127490-cbk-treasury-open-door-stablecoin-transfers-under-new-payment-plan)). The honest answer is speed, price and trust before incumbents ship, not a durable secret.

**"Why USD-X rather than USDT/USDC?"** The evidence does not favour USD-X for users. Kenyans already hold USDT and reach it through Binance P2P (largest KES market, no taker fee, ~0.6% premium on one day) and Yellow Card ([Techweez](https://techweez.com/2026/07/16/inside-kenya-booming-stablecoin-economy/), [stablecoininsider](https://stablecoininsider.org/usdt-to-kes/)). No source found suggests a mass-market user cares which token sits behind the balance. Grey sells a plain USD account and does not need a branded token. USD-X is defensible only as the reserve and licensing story (issuer under CBK rules, published reserves), not as something the customer sees. Recommendation from the evidence: show "USD" in the app, keep USD-X invisible, and pitch withdrawal reliability instead.

## Sources not reached

Reddit (blocked for the search tool), Safaricom pages (403: GlobalPay FAQ, Ziidi), TechCabal Swypt and PayPal-in-M-Pesa articles (403), Globenewswire ADI release (403), Google Play pages for Grey (404), Hisa and Grey Apple Kenya listings (404/403), Yellow Card blog (404), Equity tariff PDF (not read). Tala and Branch figures come from aggregators only.
