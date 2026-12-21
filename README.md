# iCount integration and operational finance database

This project provides an initial private Google Sheets workflow, with an iCount API v3 **read import and explicitly approved deal creation**. iCount remains the official accounting source. Never store tokens, real customer data, sheet IDs, accounting exports or PDFs in this repository.

## Setup (owner only)
1. Use the private finance Google Sheet provided separately. Keep edit access restricted to trusted office operators. In Extensions → Apps Script, create a bound project, replace Code.gs with this file and set the manifest from appsscript.json. Save and reload the spreadsheet. Do not deploy as a public web app.
2. In iCount, use Settings → Automation → API Tokens. Create a dedicated restricted user and token with only required read permissions and deal creation permission. Use the sandbox to test where possible (separate workbook only).
3. Spreadsheet menu "ניהול כספים" → "הגדרת חיבור iCount". Enter the token directly into the password field. It is stored in that person's Apps Script User Properties, never in the Sheet or Git. Do not send the token in chat, put it in code, or share it by email. The bound script's source is editable by spreadsheet editors; restrict editors and audit the script before running it. Revoke/rotate the token if sharing changes or a leak is suspected.
4. Run the read-only connection test. Then sync a small period (e.g. one week), check the document and expense counts against iCount, confirm the actual response shape and date parsing, and rerun to confirm no duplicate records. Then import earlier periods in manageable batches.
5. Select a document row and use the PDF link command if needed. Access to source PDFs remains private.

## Issue a deal (חשבון עסקה)
After the dedicated token works and client sync succeeds, select a unique approved row in דרישות תשלום with a valid REQ ID, existing mapped client, description, and positive two-decimal gross amount. The menu command shows the client and exact gross amount for explicit approval. Only deal, ILS, quantity one, unitprice_incvat, and no payment or message are sent. The confirmed iCount client ID/name must also match the source. On successful response, the document ID is recorded in column M; the request does not automatically become sent or paid. Verify the actual gross amount and PDF in iCount, then sync the source period.
For the first POC, use the owner's existing client mapping, description “בדיקה”, gross 1.00 ILS and no send. This workflow has not yet been live-tested. Do not create a duplicate if the first attempt is uncertain.

## Model
- Projects: contract totals, approved requests, amounts collected, remaining, next collection.
- PaymentRequests: demand/milestone distinct from formal document and from cash collection.
- Receipts: one actual verified money movement, not one document. Allocations links a receipt to one or several requests and blocks over-allocation.
- Expenses: operational obligation; Payments: verified cash movements, including partial settlement.
- ICountDocuments / ICountExpenses: source-only staging with unique keys and source state. No automatic posting into verified cash or a tax ledger. Imported document paid/withholding sums are not necessarily cash receipts.
- Products and services: local service catalog with optional iCount item IDs; pricing and VAT are validated manually on import.
- ILS only in operational totals; foreign currency and tax/cancellation/withholding effects require review. The source expense field expense_sum is not assumed to be either net or gross. Reconcile bank entries separately.
- Monthly CSV export is for accountant review, not a statutory import/file specification. Confirm the accountant's preferred format, coding, VAT and allocation fields before relying on it.

## Official documentation verified 2026-12-21
- https://apiv3.icount.co.il/#/welcome (JSON POST, Bearer token, sandbox)
- https://apiv3.icount.co.il/#/module/doc/search
- https://apiv3.icount.co.il/#/module/doc/info
- https://apiv3.icount.co.il/#/module/expense/search
- https://apiv3.icount.co.il/#/module/client/get_list
- https://apiv3.icount.co.il/#/module/supplier/get_list
- https://apiv3.icount.co.il/#/module/inventory/get_items
- https://www.icount.co.il/mcp/ (optional official MCP for direct AI interaction; begin with read-only /mcp, OAuth)
- https://apiv3.icount.co.il/#/module/doc/create (deal creation, iCountDocItem and sanity_string)
 
## Safety
Read-only allowlist plus a separate fixed deal creation path. HTTPS-only fixed hosts, no redirect, no token/response dump in logs. No invoice/receipt creation, deletion, email, SMS, charges or payment links. No automated retries of financial writes. A unique request ID produces a stable sanity_string (30 chars); persistent document properties block retry even on uncertain API responses. Confirm any uncertain result directly in iCount; never clear the guard to blindly retry.

Initial limits: 1,000 records per tab, bounded formulas. Exceeding the capacity requires expansion of sheet grid, filter, formulas, validations and code in tandem. API result size is bounded; smaller date ranges are required if source query reports too many results. Imported source tabs may update existing rows by stable iCount ID; operational/master rows preserve existing local input. Export generates individual CSV downloads in the private spreadsheet dialog; no broad Drive scope and no automatic sharing.

## Local tests
`node tests.mjs` runs offline mapper, token guards, date checks, CSV, pagination and duplicate-key tests using mock data. Offline deal payload/guard checks also cover 1.00 gross, nonpositive/overprecision values, invalid client, and omitted payment fields. Live token authentication, deal creation and PDF verification still require a real account test.
