# Offer: "The Get-It-Back Dollar Account"

Built with the Offers lens method. Sources: [panel v1](panel-v1/results.md), [panel v2](panel/results.md), [competitors](competitors.md), [board](board.md).

## 1. Problem list (buyer's words first)

Before buying
1. "Is it licensed by the Central Bank?" (19/20 in v1)
2. "What if my money gets stuck and I can't get it back to M-Pesa?" (panel; also the #1 competitor complaint: Grey, Chipper, Hisa)
3. "I know someone who lost money on a crypto app." / "Sounds like crypto."
4. "No reviews, nobody I know uses it."
5. "Why dollars? I earn and spend shillings." (need)
6. "I'm broke by the 15th; I have nothing to hold." (need)
7. "M-Shwari and Ziidi pay me interest; this doesn't."
8. "Another app wanting my ID and selfie. Is my data safe?"
9. "The 1% fee eats my small savings."
10. "I'd have to install another app." ("if it worked inside M-Pesa")
11. Deposit fees (Grey's most repeated fee complaint)

During
12. Repeated KYC / surprise verification holds (Grey, Hisa)
13. Slow support, "they reply once a day" (Grey)
14. Not knowing the rate until after (rate surprises)
15. Withdrawal "feels like a court petition" (Hisa)

After
16. Account frozen with no explanation (Grey, Chipper)
17. "Who do I run to if it goes wrong?"
18. Does the company survive? Are the dollars really there?

## 2. Solutions, scored (value 1–5, cost 1–5; cost is a judgement until the CFO has numbers)

| # | solution | kills | value | cost | keep? |
|---|---|---|---|---|---|
| A | Open only after the CBK licence; waitlist before | 1, 17 | 5 | 2 | yes (honest; no other way) |
| B | Free first round trip (KES 100 in, convert, out) | 2, 4, 15 | 5 | 1 | yes |
| C | Withdrawal promise: 30 min to M-Pesa or fee back + KES 100 | 2, 15, 16 | 5 | 2–3 (depends on failure rate) | yes, capped |
| D | Daily public reserves page; reserves at a licensed Kenyan bank | 3, 18 | 4 | 2 (already built: reserves + attestations) | yes |
| E | Free M-Pesa top-up and withdrawal; one 1% fee shown before confirm | 9, 11, 14 | 4 | 3 (M-Pesa charges absorbed) | yes |
| F | KYC checked once; plain reason + human review if a hold happens | 8, 12, 16 | 4 | 2 | yes |
| G | Kenyan phone + WhatsApp support 7am–10pm | 13, 17 | 4 | 3 | yes, small team |
| H | Hide "USD-X"; the customer sees "US dollars" | 3 | 3 | 1 | yes |
| I | Interest on dollar balances (share T-bill yield) | 7 | 5 | 4 (licence/CMA question) | **not yet**: needs legal answer |
| J | Chama/group accounts | 4, distribution | 4 | 4 | later |
| K | Works inside M-Pesa (paybill / USSD) | 10 | 4 | 5 | later |
| L | Loans, insurance, investments, crypto trading | none of the top objections | 2 | 5 (each needs a licence) | **switch off for launch** |

## 3. The stack

- **Core:** *Dollars you can always get back to M-Pesa.* Top up from M-Pesa, hold US dollars, cash out to M-Pesa in minutes.
- **Bonus 1, "Try it with KES 100":** your first round trip costs nothing.
- **Bonus 2, "See the dollars":** a public page shows the reserve balance daily, held at a licensed Kenyan bank.
- **Bonus 3, "A person, not a bot":** Kenyan phone and WhatsApp, 7am–10pm. KYC is checked once.
- **Guarantee, "Withdrawal promise":** if a withdrawal to M-Pesa hasn't arrived within 30 minutes, we refund the fee and add KES 100. Cost model pending in `/founder-cfo`: exposure = KES 100 × late-withdrawal rate × withdrawals. Cap: one payout per customer per day.
- **Urgency (true):** waitlist members convert their first $100 free in the first 60 days after launch.
- **Name:** The Get-It-Back Dollar Account.

## 4. Value equation (before → after)

| element | v1 | v2 | what moved it |
|---|---|---|---|
| Dream outcome | 5 | 5 | unchanged; "save in dollars" still doesn't resonate with buyers who have no surplus |
| Perceived likelihood | 2 | 4 | licence-first launch (A), withdrawal promise (C), public reserves (D) |
| Time to result | 5 | 6 | the free KES 100 round trip lets the result be seen in minutes |
| Effort and sacrifice | 4 | 5 | one fee, free M-Pesa in and out, KYC once |

## 5. Re-test (same 20 buyers, seed 101021)

- **v1: 0 buy · 20 pass. v2: 1 buy · 19 pass (5%).**
- **Trust fell from 19 to 14; need rose from 1 to 5.** Once trust is partly answered, the next wall is need: low-income buyers "broke by the 15th" have no dollars to hold.
- **The buyer who flipped (P018)** already buys USDT on Binance P2P: "the spreads and scam risk annoy me, so dollars held at a licensed bank that I can pull back to M-Pesa is useful. The free first round trip means I can test it with KES 100."
- **Several noes now name the free KES 100 trial as their first step** once the licence is granted ("Then I would try KES 100").

## 6. What this means

The offer isn't the main problem. The **market slice** is. For the mass market the founder picked, a dollar account is a weak need until people have surplus, and trust can't be fixed by wording before a licence exists. The evidence points to a narrower first customer: **Kenyans who already hold or buy dollars (USDT on Binance P2P, freelancers, people receiving money from abroad)** and are tired of P2P spreads and scams. The mass market comes later, through chamas and M-Pesa-native access.
