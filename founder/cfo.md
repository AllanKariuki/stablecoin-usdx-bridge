# CFO note v2 (read this first)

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

# Unit economics: DAMP v2: pay with what you hold (all figures KES; ESTIMATES unless cfo-sources.md says otherwise)

Every number below comes from the input file. Nothing is looked up or guessed.

## One active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-months

| line | per active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-months |
| --- | ---: |
| Price | $77.25 |
| FX hedging on conversions ~0.2% of converted (estimate) | -$6.45 |
| Withdrawal promise payouts (estimate) | -$2.00 |
| Per-customer KYC/SMS/support amortised (estimate) | -$10.00 |
| **Contribution** (what each active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-months leaves to pay the fixed costs) | **$58.80** (76%) |

## The margin that matters

Fixed costs: $3,000,000 a month (Team: 4 engineers, 1 compliance officer, 2 support (estimate) $2,500,000, Cloud, KYC vendor minimums, SMS (estimate) $250,000, Monthly reserve attestation + legal retainer (estimate) $250,000).

- **Break-even: 1,701 active customer-month (6 merchant payments avg KES 1,500, 4 P2P sends, 0.5 conversions of KES 6,450); volume is active customers / 30 so the monthly table counts customer-monthss a day.** Below that you lose money every month.
- **Profit margin at your plan** (2,000 a day): **11%** of every sale, after every cost.
- Capacity: 1000000 a day.

## Year 1, month by month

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

## What if

| scenario | margin at plan | break-even a day | year 1 profit |
| --- | ---: | ---: | ---: |
| Base plan | 11% | 1,701 | -$25,351,332 |
| Price -10% | 2% | 1,958 | -$26,750,328 |
| Volume -20% | -5% | 1,701 | -$27,481,065 |
| Unit costs +15% | 8% | 1,785 | -$25,852,525 |

## Red flags

- Year 1 loses money on operations (-$25,351,332).
- The startup spend is not earned back within year 1.
