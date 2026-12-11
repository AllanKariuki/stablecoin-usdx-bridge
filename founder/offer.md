# Offer v3: "Pay with what you hold"

Premise (founder, 2026-12-09): customers pay directly in KES, USD or crypto. Conversion is a feature, not a step. The v1/v2 offer ("The Get-It-Back Dollar Account") is in [v1/offer.md](v1/offer.md). Evidence: [panel v3](panel/results.md), [panel v2](panel-v2/results.md), [competitors-v2](competitors-v2.md), [board v2](board.md).

## 1. What v3 added to the problem list

v3 kept the trust problems from v1/v2 (licence, stuck withdrawals, "crypto is a scam", data safety, no reviews) and added:

19. "Sending money should cost less than M-Pesa." (P011: the one new switching reason)
20. "It has to work at my usual shops." (P011): the two-sided cold start every board member raised
21. "A plain M-Pesa and dollars thing with no crypto." (P006, P015): the word "crypto" alone loses mass-market buyers
22. "Not open yet, nothing to buy." (P018, the v2 buyer): every pre-licence pitch hits this wall

## 2. New solutions, scored (value 1–5 / cost 1–5)

| solution | kills | value | cost | keep? |
|---|---|---|---|---|
| Free person-to-person sends in any currency | 19 | 5 | 1 (internal transfer) | yes, the headline for the mass market |
| Pay directly from the wallet that matches the payee; conversion only if you choose it | 20, and the fee objection (P019) | 4 | 2 (UX change) | yes |
| Merchants keep what they receive (KES, USD or stablecoin), with a per-currency balance | 20 (merchant side) | 4 | 3 (multi-currency merchant settlement) | yes; it's the gap competitors-v2 found |
| Founding-merchant pilot: 50 merchants in one area, 0% fee for 6 months | 20 | 5 | 3 (field sales) | yes |
| Two front doors: "Shillings & dollars" by default; crypto shown to people who choose it | 21 | 4 | 1 (copy + a preference) | yes |
| Use a licensed third-party stablecoin (USDT/USDC) rather than issuing USD-X at launch | trust, capital | 4 | 2 | yes, recommended (KES 300M issuer capital, cfo.md) |
| Waitlist + licence-first (built #73) | 22 | 5 | 1 | keep, but measure waitlist joins, not buys |

## 3. The stack

- **Core:** *Pay with what you hold.* Shillings, dollars or crypto, straight to people, shops and bills, with no cashing out first.
- **Bonus 1:** sending to anyone on DAMP is free, in any currency.
- **Bonus 2:** shops on DAMP keep what you pay them, so a shop can be paid in dollars and keep dollars.
- **Bonus 3 (kept):** the withdrawal promise (30 minutes or KES 100), a free first round trip, a daily public reserves page, and a human on the phone.
- **Urgency (true):** founding-merchant places are capped at 50; the first USD 100 converts free in a customer's first 60 days.
- **Name:** "Pay with what you hold."

## 4. Value equation (v2 → v3)

| element | v2 | v3 | moved by |
|---|---|---|---|
| Dream outcome | 5 | 6 | pay anywhere, send free |
| Perceived likelihood | 4 | 4 | unchanged until the licence and real merchants exist |
| Time to result | 6 | 6 | — |
| Effort | 5 | 6 | no conversion step; pay from the matching wallet |

## 5. Re-test

- **v3 panel: 0 buy · 20 pass** (v1 0/20, v2 1/20). The v2 buyer moved to "timing: not open yet".
- **No fourth simulated run.** Three runs show any pre-licence pitch scores near zero, because most buyers named the licence and people they know withdrawing as what would change their mind. The next test must be real: a waitlist conversion rate and a merchant pilot (launch.md).
- **What v3 did reveal:** free sending and "works at my usual shops" are the mass-market levers, and "crypto" must not lead.
