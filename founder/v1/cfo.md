# CFO note (read this first)

**numbers.json now uses the adopted pricing: 1% to convert, with M-Pesa charges passed through at cost (scenario b below).** The table under the line is that scenario.

**Every input is an ESTIMATE** (see [cfo-sources.md](cfo-sources.md)). This is the shape of the economics, not a forecast. Have an accountant check the structure, payroll and tax before money moves; this is not financial, tax or legal advice. All amounts are KES (the tool prints `$`).

- **The margin:** at 1% on a USD 50 conversion, revenue is KES 64.50. Absorbing both M-Pesa charges leaves **KES 14.50 (22%)**. Break-even is **6,897 conversions a day**, and the margin at plan (3,000/day) is **-29%**.
- **The line to watch: absorbed M-Pesa charges, not the price.** They eat KES 35 of every KES 64.50.
  - Stop absorbing the top-up charge (the customer pays M-Pesa's normal paybill charge, as for any bill): contribution **KES 34.50 (53%)**, break-even **2,899/day**, margin at plan **+2%**.
  - Also pass the withdrawal charge through at cost: contribution **KES 49.50 (77%)**, break-even **2,021/day**, margin at plan **+25%**.
  - Raising the fee to 1.25% while absorbing both charges is worse: margin at plan **-3%**, break-even 3,268/day.
- **Cash:** every scenario loses money in year 1 because of the ramp. The base case needs **KES ~40.8M** before it pays for itself, excluding regulatory capital, which is unknown and is likely the largest item. The best scenario (b) still loses **KES ~18.2M** in year 1 operations.
- **Three ways to improve the margin (from the what-ifs):**
  1. Don't absorb the M-Pesa top-up charge: +20 points of margin at plan (-29% to +2%).
  2. Pass the withdrawal charge through at cost, keeping the free *first* round trip and the free-$100 launch offer as promotions: +23 more points (to +25%).
  3. Earn on the float. Reserves held in T-bills earn yield that this model doesn't count (it isn't modelled because the rate and the licence's investment rules are unknown). At any positive yield, this is the lever that pays the fixed costs at low volume.
- **Board money conditions:** "non-zero pricing with unit economics" is **partly met**: 1% works only if M-Pesa charges are passed through. "An honest guarantee the CFO can afford" is **met on estimates**: the withdrawal promise costs about KES 2 per conversion at a 2% late rate. It becomes unaffordable only if late withdrawals pass about 20%.

**Pricing change this implies:** keep 1% to convert, but say "no DAMP fee on top-ups or withdrawals; M-Pesa's own charge applies", rather than "free". The first round trip and the launch $100 stay free as true, time-boxed promotions.

---

# Unit economics: DAMP Get-It-Back Dollar Account (all figures KES; ESTIMATES unless cfo-sources.md says otherwise)

Every number below comes from the input file. Nothing is looked up or guessed.

## One conversion (avg USD 50 = KES 6,450; M-Pesa top-up and withdrawal charges passed through at cost)

| line | per conversion (avg USD 50 = KES 6,450; M-Pesa top-up and withdrawal charges passed through at cost) |
| --- | ---: |
| Price | $64.50 |
| FX hedging / liquidity cost ~0.2% (estimate) | -$13.00 |
| Withdrawal promise payouts: KES 100 x 2% late (estimate) | -$2.00 |
| **Contribution** (what each conversion (avg USD 50 = KES 6,450; M-Pesa top-up and withdrawal charges passed through at cost) leaves to pay the fixed costs) | **$49.50** (77%) |

## The margin that matters

Fixed costs: $3,000,000 a month (Team: 4 engineers, 1 compliance officer, 2 support (estimate) $2,500,000, Cloud, KYC vendor minimums, SMS (estimate) $250,000, Monthly reserve attestation + legal retainer (estimate) $250,000).

- **Break-even: 2,021 conversion (avg USD 50 = KES 6,450; M-Pesa top-up and withdrawal charges passed through at cost)s a day.** Below that you lose money every month.
- **Profit margin at your plan** (3,000 a day): **25%** of every sale, after every cost.
- Capacity: 100000 a day.

## Year 1, month by month

| month | conversion (avg USD 50 = KES 6,450; M-Pesa top-up and withdrawal charges passed through at cost)s a day | revenue | profit | cumulative (after $10,000,000 startup) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 30 | $58,050 | -$2,955,450 | -$12,955,450 |
| 2 | 80 | $154,800 | -$2,881,200 | -$15,836,650 |
| 3 | 150 | $290,250 | -$2,777,250 | -$18,613,900 |
| 4 | 250 | $483,750 | -$2,628,750 | -$21,242,650 |
| 5 | 400 | $774,000 | -$2,406,000 | -$23,648,650 |
| 6 | 600 | $1,161,000 | -$2,109,000 | -$25,757,650 |
| 7 | 850 | $1,644,750 | -$1,737,750 | -$27,495,400 |
| 8 | 1,100 | $2,128,500 | -$1,366,500 | -$28,861,900 |
| 9 | 1,400 | $2,709,000 | -$921,000 | -$29,782,900 |
| 10 | 1,800 | $3,483,000 | -$327,000 | -$30,109,900 |
| 11 | 2,300 | $4,450,500 | $415,500 | -$29,694,400 |
| 12 | 3,000 | $5,805,000 | $1,455,000 | -$28,239,400 |

- **Year 1 operating profit: -$18,239,400** on $23,142,600 of revenue.
- After the $10,000,000 startup spend: -$28,239,400.
- Startup money earned back: not within year 1.
- Cash you need before it pays for itself: **$30,109,900**.

## What if

| scenario | margin at plan | break-even a day | year 1 profit |
| --- | ---: | ---: | ---: |
| Base plan | 25% | 2,021 | -$18,239,400 |
| Price -10% | 17% | 2,323 | -$20,553,660 |
| Volume -20% | 12% | 2,021 | -$21,791,520 |
| Unit costs +15% | 22% | 2,117 | -$19,046,700 |

## Red flags

- Year 1 loses money on operations (-$18,239,400).
- The startup spend is not earned back within year 1.
