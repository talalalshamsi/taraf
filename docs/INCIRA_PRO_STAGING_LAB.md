# INCIRA PRO — Phase 2B (synthetic staging adapters and test lab)

Phase 2B extends PR #15's in-memory contract without modifying either live
application, PWA, API, data, invoice numbering or stock. Phase 1 remains in PR
#14. This is the next reviewable change in the same repository, not a new product.

## Real source compatibility boundary

Observed current INCIRA backup is schema `version:2` with `orders,products,events,stock`;
TARAF export uses `app:"print3d-calc",v:6` with `jobs,spools,log,invs` and
additional settings. These shapes are reproduced by the synthetic fixture.
The adapter supports these exact export versions only. It validates the
selected fields and critical ID uniqueness; it is NOT a comprehensive
replacement for native app backup validators or schema migrations.

The existing production `R.totalCost` is computed/estimated, and `ded`
comes from the stock deduction logic at the job's status transition. Neither
proves physical consumption or final expense. The staging adapter exposes
them as estimated/recorded values and requires explicit, independently
reviewed actual cost in AED fils and actual consumption in centigrams
before recording a completion. User confirmation in the synthetic lab is
not real inventory evidence.

The adapter rejects a source reference collision, production job or spool
ID collision, duplicate ledger movement or document number, impossible
spool balance, unsupported currency, quantity or due-date mismatch, absent
job, incomplete job, missing spool mapping or missing actual confirmation.
Any mismatch requires reconciliation; it never guesses/migrates.

## Running the synthetic lab

Serve this repository's candidate branch locally (no external service):
`python3 -m http.server 8000` then open `http://localhost:8000/lab/`.
The lab uses hardcoded synthetic inputs only. No file picker, true backup
import, localStorage, network API or persistent database is available.
No additional stock debit, customer data copy or invoice generation occurs.
The interface demonstrates request, link, confirmation, completion, replay,
temporary in-memory backup, reset and restore. Closing/reloading discards
the state.

## Verification and gaps

- `node --check integration/bridge.mjs`, adapters.mjs, demo-fixtures.mjs and
  lab/lab.mjs: PASS.
- `node --test tests/*.test.mjs`: 41/41 tests passed (22 contract, 18 adapter,
  1 lab controller with a DOM stub). The last test is not a real browser test.
- Static element IDs and controller bindings checked; actual browser
  layout, PWA caching and physical iPhone navigation have not been verified.
- No real export/restore or cloud access was used. No live production adapter
  or data migration has been enacted, and the UI is not published.

## Before actual integration

Require independent source review; audit both real backup schemas on
an isolated environment with user authorization and sanitized reports.
Ensure actual production quantities and invoice numbering remain correct.
Define mapping for multi-job/partial orders, movement-level idempotency,
transactional storage and concurrency, auth, reconciliation and rollback.
Confirm inventory owner per spool before enabling any live transfer.
Verify both original app restore paths and offline/mobile/browser behavior.
Never pass a real full backup to a public reviewer or import unverified data.
