# Validation status

- Official iCount v3 interactive documentation reviewed: JSON POST Bearer authentication, sandbox, document search/details, expenses, clients, suppliers, inventory.
- Local offline JavaScript tests passed (mapping, input dates, read-only allowlist, pagination and duplicate prevention).
- Native Google Sheets isolated-copy test (fictional numbers, then test file moved to Trash):
  - Contract and approved request 1,180 ILS; verified receipt 500; allocate 300 → open demand 880; unallocated receipt 200; next collection 880.
  - Expense 236; verified payment 100 → outstanding expense 136.
  - Actual cash flow 400; planned net movement for matching month 1,144 (actual net 400 + unpaid 880 less unpaid expense 136).
  - Change allocation to 600 against the same receipt of 500 → rejected as over-allocation; allocation removed from collection totals; original receipt remains 500 in verified cash; one exception flag.
- Native spreadsheet time zone and RTL, formulas and status dropdowns verified via Google Sheets API. Visual inspection was performed on the initial local workbook; the live Google Sheet browser required a signed-in session, so final native visual inspection was not possible.
- NOT TESTED LIVE: iCount business account token/permissions, Apps Script deployment, source response shapes and pagination against the actual account, PDF availability, bookkeeper import conventions.
- Production mutations disabled. Operational cash rows and accounting source records remain separate. Extension of the 1,000-row capacity and accounting treatment for refunds, foreign currency, withholding, and corrections need further acceptance testing.
