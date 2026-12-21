# Validation status

- Official iCount v3 interactive documentation reviewed: JSON POST Bearer authentication, sandbox, document search/details, expenses, clients, suppliers, inventory.
- Local offline JavaScript tests passed (mapping, input dates, read-only allowlist, pagination and duplicate prevention).
- Native Google Sheets isolated-copy test (fictional numbers, then test file moved to Trash):
  - Contract and approved request 1,180 ILS; verified receipt 500; allocate 300 → open demand 880; unallocated receipt 200; next collection 880.
  - Expense 236; verified payment 100 → outstanding expense 136.
  - Actual cash flow 400; planned net movement for matching month 1,144 (actual net 400 + unpaid 880 less unpaid expense 136).
  - Change allocation to 600 against the same receipt of 500 → rejected as over-allocation; allocation removed from collection totals; original receipt remains 500 in verified cash; one exception flag.
- Native spreadsheet time zone and RTL, formulas and status dropdowns verified via Google Sheets API. Native live spreadsheet opened successfully under the office Google account; the bound script was saved and the custom finance menu rendered. The initial authorization was canceled before granting broad Drive access. Revision 0.1.1 removes the Drive scope and provides individual CSV downloads in a private dialog.
- NOT TESTED LIVE: iCount business account token authentication, runtime export download, source response shapes and pagination against the actual account, PDF availability, bookkeeper import conventions.
- Version 0.2.0: official doc/create + iCountDocItem parameters reviewed, documented deal-only write path with gross-inclusive item pricing, no send/pay link, stable key and persistent attempt journal; offline payload/guard tests passed. No actual document issued and no live write verification. Operational cash rows and accounting source records remain separate. Extension of the 1,000-row capacity and accounting treatment for refunds, foreign currency, withholding, and corrections need further acceptance testing.
