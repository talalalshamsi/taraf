# INCIRA PRO — Stage 3A: approved ownership, multi-job/partial fulfilment, private audit

## Approved direction (Talal, 2026-12-18)

- INCIRA sales is the canonical authority for customers, sales orders, payments
  and invoices. TARAF production is the authority for print jobs, print stock
  and print costs; no duplicate stock debit in bridge.
- Support multiple production batches per sales order and partial delivery.
- Audit backup files locally without sharing customer data.

These decisions direct the architecture. They do not authorize a live data
migration, merging the previous draft PRs, or publishing.

## Prototype

`integration/multi-job.mjs` defines schema v2 of the synthetic bridge as a
bounded, validated event log. `openSalesOrder` uses the existing eligible sales
order adapter to obtain stable reference, quantity and date. Allocate jobs
explicitly, with globally unique batch IDs. Sum of active allocations may
not exceed ordered quantity; cancelling an unstarted batch releases its
allocation but preserves history. A production job ID may be linked once;
completion requires the matching job, a unique event ID, confirmed actual cost
in AED fils and nonempty usage in integer centigrams. This report never
changes stock. Multiple independently identified partial deliveries are
permitted only for completed batches; their sum cannot exceed batch quantity.
The sales summary reports allocated, produced, delivered and remaining
quantities without pretending completion means delivery. It aggregates costs
and usage once per completed job, not per delivery. No sale or invoice
changes, nor customer details, are stored.

`applyMultiCommand` requires expected revision, canonical operation ID and
payload. Same operation+payload is a replay even when the revision advanced;
a changed payload is a conflict. Stale distinct updates are refused. The
snapshot is rebuilt/validated; invalid or overflowing changes are rejected
without changing the supplied state, and successful states remain exportable
within the 12M-character limit. This is an in-memory optimistic concurrency
contract, NOT a durable transactional store or cross-device lock. Requires
server-side authentication, atomic persisted compare-and-swap/idempotency,
permissions, provenance and fault-injection before real use.

`migrateBridgeV1` deterministically converts only the staging bridge v1, not
the two existing app backups. It builds one batch per old ticket, copies
validated completed reports, never infers delivery, rejects missing actual
usage and leaves the input untouched. The operation replay approach is
deliberately simple and is not a performance design for large production
history. Capacity is bounded; large migrations may require manual review.

## Private local preflight

Serve candidate source locally in an isolated directory and open `/audit/`
(the draft has NOT been deployed). Choose both app-export JSON files;
`audit/audit.mjs` reads files in browser memory, has no uploader, API request,
storage write or import, and offers a sanitized JSON summary only. CSP
restricts connection and form requests. Raw reports are never transmitted
by the code. The user can clear selected files. Download functionality is
not yet verified on a physical iPhone.

`integration/privacy-audit.mjs` checks expected export versions, selected
required bounded lists, duplicate/missing source references, jobs, spool
IDs, inventory movements and document numbers, invalid balances, currency
and exact spool-ID overlap. It emits fixed codes/counts only, no individual
order/customer/spool/invoice references, values, names, phone, or filenames.
An overlap is a reconciliation candidate, NOT permission to combine records.
INCIRA centrally allocated invoice numbers and full source schemas/restores
are not proven from this local export: the report deliberately never says
production READY. Production is the approved owner for printing stock, but
actual existing spool mapping must be reviewed before enabling transfers.

## Tests and release gates

`node --test tests/*.test.mjs` — 69/69 synthetic tests passed (41 previous,
16 multi-job, 11 audit, 1 audit controller DOM stub). Syntax checks for new
modules PASS. Browser/mobile layout and actual file picker/download are not
tested. Prior local preview attempt was blocked because the cloud browser
could not access the executor's loopback; no public preview or live data was
used. No real backup files received or examined.

Before release: independent review; run actual browser and iPhone tests
on staging; local audit of the two real backup files with owner's permission,
review only sanitized summary, confirm unique spool ownership mapping and
reconcile collisions; implement durable transactions + access control and
test concurrency, real adapter semantics, offline/retry, rollback and
complete native backups/restores in isolated synthetic/authorized data
environment. No automatic import of a true backup and no real inventory
debit or invoice action in this branch.
