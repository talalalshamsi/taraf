# INCIRA PRO — consolidated release rehearsal (18 December 2026)

## Single review
This pull request contains the unified workspace portal (PR14), integration
contract (PR15), adapters and staging lab (PR16), multi-job fulfilment/private
audit (PR17), plus the consolidated local rehearsal. Review this candidate
as one unit; prior draft PRs are historical milestones, not separate release
approvals. No live merge, deployment or data migration is authorized.

## Run and verify the isolated prototype
Use Node.js 24+ with built-in node:sqlite and Python 3 on a computer:

    node --test tests/*.test.mjs
    python3 tests/test_unified_workspace.py
    node release/server.mjs

The launcher binds only to 127.0.0.1:8000, stores a separate synthetic
SQLite database under release/.incira-staging-only (ignored by Git), and
prints three randomly generated role tokens to the local terminal. Do not
share these tokens, expose this server, change its bind address, enter real
records, or use a live database. Open http://127.0.0.1:8000/ on that computer.
The browser holds its token in memory only. No service worker, cloud storage,
real invoice, real printer operation, or live localStorage read/write.
The launcher is a local-only rehearsal, not an iPhone-accessible HTTPS
preview or a production authentication system. A separately secured staging
environment is required for cross-device/iPhone review.

## What is implemented
- INCIRA remains the authority for customers, sales, payments and invoices;
  TARAF remains the authority for production, printing stock and actual costs.
- Unified responsive dashboard for one fictional four-piece order, two print
  batches, confirmed actual costs, inventory and partial deliveries.
- Role tokens for rehearsal: admin creates/restores/exports; sales opens,
  allocates, cancels unstarted batches and records delivery; production starts
  and confirms production. These are role gates, not real user accounts,
  tenant isolation or hardened production authentication.
- SQLite transactions: state/history version and all synthetic spool movements
  commit together. Idempotent operation IDs prevent repeat deductions;
  conflicting payloads, stale revisions, shortages, invalid mapping and
  unconfirmed actuals fail closed. Currency in integer fils, usage in centigrams.
- Export/restore into a new workspace with ledger reconstruction, no original
  replacement. UI allows downloading and restoring an exact fixed-plan demo
  backup from disk or current session; it validates/reconstructs on-device
  before sending to the loopback server. Other exported synthetic API variants
  may be tested through the API, not the restricted UI.
- Private audit page reads two native-format files locally and outputs counts
  and fixed finding codes only; separate from restore, no file uploads.
- Strict origin/host checks, bearer auth, allowlisted static paths, CSP,
  no-store cache, bounded JSON bodies, and fixed error codes.

## One consolidated manual review after a private HTTPS staging setup
1. On desktop and physical iPhone Safari, verify RTL/landscape, safe-area,
   touch targets, no clipping; open the workspace and switch to each section.
2. Using only generated demo data, open order, allocate two batches, start,
   confirm actuals, partially deliver and finish; verify no duplicate stock
   deduction when replaying the same completion.
3. Verify role restrictions and two-session conflict handling; logout.
4. Save a demo backup, restore from Files into a fresh workspace, verify
   both original and restored data. Try a non-demo file: rejected locally.
5. Verify old customer/orders and production application links separately
   with no live data mutation. Test existing PWA QR/print/offline workflows
   and actual invoice preview against sanitized fixtures as applicable.
6. With owner's authorization, run the read-only local audit on the actual
   native backup files; review its sanitized report only. Do not upload raw
   backups or import them into this rehearsal.

## Evidence and unresolved release gates
81/81 Node tests passed (69 previous + 12 new SQLite/HTTP/restore/UI
controller tests); 13 static portal assertions passed; module syntax passed.
The DOM controller test uses a stub, with real local HTTP/SQLite; no actual
browser or iPhone was tested. No real backups received or validated.
SQLite with loopback tokens is a concrete transactional rehearsal, not the
final hosting architecture. Public/private remote staging is NOT configured.
No actual cross-origin source integration, production authentication, real
data migration, source-ledger reconciliation, full source invoice/QR/PWA
checks, or true data rollback has been completed. Production stock timing
must be reconciled with existing TARAF consumption handling before enabling
any integrated write; never deduct twice. Unique real spool and invoice
identities, real backup/restore, production hosting and authorization must
be established and verified before release. Performance of the replay log
on large histories must be evaluated before using live data.

Verdict: READY for isolated synthetic code review and local rehearsal only.
BLOCKED for live publication, merge, real records or real stock changes.
