# Operations: DAMP

Rules and requirements differ and change. Confirm every licensing item with the regulator or a Kenyan fintech lawyer. This is not legal advice. Supplier prices below are "quote needed" unless linked; none has been obtained, so numbers.json stays an estimate.

## 1. The daily cycle (C = the customer sees it)

1. **06:00** Reconciliation run: ledger vs bank (trust account), M-Pesa paybill and B2C statements, and on-chain USD-X supply (already built: reconciliation jobs, breaks surfaced in the Ops Console).
2. **06:30** Publish yesterday's reserve balance to the public reserves page. **(C)**
3. **07:00–22:00** Support line and WhatsApp open. **(C)**
4. **All day** Top-ups (C2B callback → ledger credit), conversions (pricing quote → atomic FX), withdrawals (B2C → callback → settle). **(C)**
5. **All day** Withdrawal monitor: any B2C older than 20 minutes is escalated, and at 30 minutes the promise payout is applied automatically. **(C)**
6. **All day** KYC review queue and compliance alerts (Ops Console).
7. **17:00** Treasury: FX position vs limits, rebalance to the bank if exposure is breached (already built: exposure limits, rebalances).
8. **Weekly** Liquidity check: is the M-Pesa B2C float large enough for 2× the peak day's withdrawals? Top it up from the trust account.

## 2. Suppliers (quotes needed)

| input | candidates | to get |
|---|---|---|
| M-Pesa C2B paybill + B2C | Safaricom Daraja (the only M-Pesa supplier) | business tariff, B2C float terms, settlement times |
| Trust / reserve bank account (KES + USD) | Kenyan banks with custody for payment firms (shortlist with counsel) | account terms, interest on balances, T-bill access |
| KYC (ID + selfie, IPRS check) | Smile ID, Metamap, IPRS via a licensed aggregator | per-check price, minimums |
| FX liquidity | the reserve bank's treasury desk; a second bank as backup | spread for USD/KES in the sizes needed |
| Reserve attestation | a Kenyan audit firm | monthly agreed-upon-procedures fee |
| Security audit / pen test | a regional or international firm | fixed-fee quote |

## 3. People (first month vs plan)

| role | month 1 | at plan (3,000/day) |
|---|---|---|
| Engineering (on-call rota) | 4 | 4 |
| Compliance / MLRO (required) | 1 | 1 |
| Support, 07:00–22:00 in 2 shifts | 2 | 4 |
| Treasury / finance ops | the founder | 1 |

Pay is an estimate (numbers.json). Kenyan statutory deductions (NSSF, SHIF, housing levy) go to the accountant.

## 4. SOPs (one page each, to write in full before the soft launch)

1. **Morning reconciliation:** run, read breaks, never publish reserves with an open break, escalate to the MLRO.
2. **A withdrawal is late:** check B2C status → re-query Daraja → if failed, re-send with the same reference (idempotent) → apply the KES 100 promise payout at 30 minutes → tell the customer the minutes and the fix.
3. **A complaint:** a named person, an acknowledgement within 15 minutes, a written outcome within 24 hours, logged as a support ticket (built).
4. **KYC hold:** tell the customer the exact document needed, a decision within 4 working hours, and check once (never re-ask for a passed check).
5. **End of day:** treasury position, float levels, open tickets handed over.

## 5. Tools

Already built: ledger, Ops Console (KYC, compliance, reconciliation, treasury, support), notifications, audit trail. To buy: Daraja (Safaricom), a KYC vendor, a cloud host (quote), WhatsApp Business API via a provider (quote), bookkeeping (Xero or QuickBooks, published pricing on their sites).

## 6. Licences and registration (confirm each)

- **Company registration and KRA PIN:** Business Registration Service (brs.go.ke), KRA (kra.go.ke).
- **Holding customer money:** a CBK authorisation (payment service provider or e-money; counsel to confirm which) under the National Payment System Act. Confirm at centralbank.go.ke.
- **Issuing USD-X:** the VASP regulations (competitors.md: issuers fall under the CBK, and no VASP licences had been issued as of 24 Nov 2026 per one source). **Decision recommended:** launch the dollar account as a licensed e-money/PSP balance held in USD at a bank, and keep USD-X as an internal settlement rail until a VASP licence exists.
- **Data protection:** register as a data controller/processor with the ODPC (odpc.go.ke).
- **AML/CFT:** register with the Financial Reporting Centre (frc.go.ke), appoint an MLRO.
- **Lending, insurance, investments:** separate regimes (CBK digital credit provider, IRA, CMA). **All stay switched off** until each is licensed.
- **Insurance for the business:** cyber and crime/fidelity cover (quote).

## 6b. v2 licensing note (pay with crypto)

Paying in crypto means DAMP provides wallets and processes payments in virtual assets. Under the VASP Act 2025 and the VASP Regulations 2026 (gazetted 22 July 2026), those are licensed activities under the CBK. Crypto isn't legal tender, but no ban on merchants accepting it was found ([competitors-v2.md](competitors-v2.md)). Stablecoin issuers reportedly need KES 300M capital, which is why launch should use a licensed third-party stablecoin rather than issuing USD-X. Confirm all of this with counsel; this is not legal advice.

## 7. Risk register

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
