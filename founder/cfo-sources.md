# CFO sources

No input in numbers.json comes from a quote, invoice or published tariff yet. Every line is an estimate for the founder to replace:

| input | value (KES) | basis | replace with |
|---|---:|---|---|
| Price per conversion | 64.50 | 1% of USD 50 at ~129 KES/USD (pricing.md); the rate is approximate | real average ticket from beta |
| M-Pesa C2B top-up charge absorbed | 20 | estimate | Safaricom's published business tariff for the paybill band |
| M-Pesa B2C withdrawal charge absorbed | 15 | estimate | Safaricom B2C tariff for the typical withdrawal band |
| FX hedging / liquidity | 13 | estimate ~0.2% | bank/liquidity provider quote |
| Withdrawal promise payouts | 2 | KES 100 × assumed 2% late | measured late rate from beta |
| Team | 2,500,000/mo | estimate for 7 people | founder's actual payroll |
| Cloud, KYC vendor, SMS | 250,000/mo | estimate | vendor quotes |
| Attestation + legal retainer | 250,000/mo | estimate | auditor and counsel quotes |
| Licensing setup | 6,000,000 | estimate; excludes regulatory capital | counsel quote + CBK capital requirement |
| Security audit | 2,500,000 | estimate | audit firm quote |
| Launch marketing | 1,500,000 | estimate | marketing plan budget |
| Ramp | 30 → 3,000/day | guess; the panel's 5% simulated buy rate is an upper bound and too weak to calibrate | waitlist size × real activation |

## v2 inputs (pay-with-what-you-hold model)

| input | value (KES) | basis | replace with |
|---|---:|---|---|
| Merchant payments per active customer-month | 6 × KES 1,500 | estimate | pilot data |
| Merchant fee | 0.5% (free ≤ 500, cap 200) | pricing.md, anchored on Lipa na M-Pesa Buy Goods (competitors-v2.md) | pilot test 0.5% vs 0.3% |
| P2P sends | 4/month, free | estimate; internal transfers, ~0 cost | pilot data |
| Conversions | 0.5/month × KES 6,450 at 1% | estimate | pilot data |
| FX hedging | 0.2% of converted | estimate | bank quote |
| KYC/SMS/support per customer-month | 10 | estimate | vendor quotes |
| Ramp | 300 → 60,000 active customers in 12 months | guess; no panel buyer bought (0/20, pre-licence) | waitlist × activation |
| Stablecoin issuer capital | KES 300M | reported in competitors-v2.md (VASP Regulations 2026); confirm with counsel | counsel |
