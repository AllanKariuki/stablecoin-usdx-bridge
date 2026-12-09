# Launch: DAMP

The target date depends on the CBK licence, which has no date. The countdown is therefore relative: **L = the week after authorisation.** Nothing takes customer money before L.

## 1. Test before you spend: the waitlist page (starts now, no licence needed)

- **Test:** a landing page with the promise, the 1% price, the withdrawal promise, the licence-first statement and a "join the waitlist" button. Channels are the three in marketing.md.
- **Success line (written before running):** **500 waitlist sign-ups in 4 weeks, with ≥ 40% from the crypto/freelancer channels, and ≥ 30% of sign-ups answering "I already hold or buy dollars".**
- **Compare with the panel:** the panel's 5% buy rate is an upper bound. If fewer than 200 sign up, go back to `/founder-offer` and test positioning 2 (freelancers) instead.
- **A/B:** 0.75% vs 1.25% (pricing.md), split on the landing page.

## 2. Countdown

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

## 3. Launch-day run sheet

- **06:00** Reconciliation clean; reserves page updated.
- **07:00** Support online (2 people); eng on-call (2).
- **08:00** First 500 invites (WhatsApp + email).
- **Every hour** Dashboard check: sign-ups, KYC pass rate, first round trips, median withdrawal minutes, B2C float level.
- **If B2C fails:** status banner, promise payouts applied automatically, X/Telegram post within 15 minutes.
- **20:00** Day-1 numbers posted publicly (honest).
- **22:00** Support handover; next day's batch confirmed only if median withdrawal is under 10 minutes.

## 4. First 30 days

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
