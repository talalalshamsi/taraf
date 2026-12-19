# INCIRA PRO — phase 2A: staged integration contract

## Scope

An executable, in-memory prototype in the existing INCIRA repository. No live
app, service worker, deployment, browser storage, Cloudflare API, invoice
numbering or inventory is modified. No external dependencies or paid services.
The contract will need explicit owner approval and actual adapter tests before use.

## Source audit (read-only)

| Source | Observed Git blob | Relevant behavior |
|---|---|---|
| `talalalshamsi/taraf` main / `orders.html` | `088ce44e307a726226e61c704e138ec5023e99dc` | `orderKey` uses a stable WEB ID or local serialKey; quantities are integer; sale price and paid are integer fils; order backup schema v2 includes independent stock, jobs and movements; `incira.orders.v1.1` is origin scoped. |
| `talalalshamsi/print3d-calc` main / `app.js` | `7ba49a4e252c8c1b5652a9fe65df0749e860c1df` | `saveJob` creates independently generated job IDs; `useStock`/ `restoreStock` mutates production spools and log; money is represented by calculated numbers and currency; jobs and spools have independent localStorage keys. |

Production's Netlify origin must stay unchanged until a verified export/restore.
Both systems have stock and invoice functions, so direct dual writes would risk
double accounting. The existing production stock path can partially deduct
when a spool is short; job deletion and edit paths need reconciliation tests
before any integration can treat the production ledger as authoritative.

## Proposed ownership (subject to review)

- INCIRA sales system: customer, sales order, payment, invoice and numbering
  authority. These fields never enter the bridge snapshot.
- TARAF production: proposed authority for stock and print usage for a linked
  3D job. Do not deduct the same usage from INCIRA stock. Existing independent
  stock and invoices remain untouched until inventory IDs, quantities and
  historical records are reconciled.
- This bridge: link source order to one production job and report a completed
  cost/usage summary, never independently create an invoice or change stock.
  One production job per source order is a phase 2A design choice; complex
  orders with multiple batches/partial fulfilment need an extended contract.

## Executable contract

`integration/bridge.mjs`, pure transformations using a versioned snapshot:

1. `queueOrder(state, order)`: explicitly select an order with service
   "طباعة ثلاثية الأبعاد" in current new/in-progress status. Use the stable
   local LOC UUID or WEB ID, quantity and due date. Validate, do not copy name,
   phone, notes, sale price, paid amount or credentials. One source reference
   cannot create two tickets. A changed quantity/date is a review conflict.
2. `linkAndStart`: explicitly attach an actual production job ID; reject
   linking the same job to a different source order.
3. `recordCompletion`: accept an authoritative production report with globally
   unique event ID, matching job ID, integer AED fils (costCents), and actual
   usage by spool in 0.01 g integer units (centigrams). Usage is a report,
   not another inventory debit. Reordered identical usage is a replay;
   different results for a completed job are a conflict.
4. `cancelQueued`: cancel only unstarted jobs. Started/completed jobs require
   human reconciliation of actual consumption; cancellation is not a stock
   credit. Existing orders/invoices are not affected.
5. `exportBackup` / `restoreBackup`: JSON bridge snapshot v1, strict schema,
   unique source/job/event IDs, bounded size, detached validation before any
   write. These backups are synthetic link records, NOT backups of the live
   applications. Revision advances only for an applied change.

Pure operations return a new validated snapshot and outcome (applied or replay)
or throw before producing a write candidate. Real cross-device concurrency,
durable atomic commits and event authentication are deliberately absent.
Do not load this prototype into either live app.

## Exit gates before adapters / release

- Independent technical/security review of the contract.
- Obtain verified exports from both existing app versions with user permission;
  originals retained, no customer records sent to reviewers. Dry-run with
  synthetic fixtures before touching any real data.
- Match local/web stable references, migrated production job IDs, spool IDs,
  currency and units, stock movement references, duplicate invoices and
  historical cancellations. Reject ambiguous mappings; provide a reconciliation report.
- Test production stock under shortage, edits, deletion, failed prints and
  cancellation. Explicitly approve which ledger owns each spool/item, and where
  existing records stay. Never silently merge or overwrite.
- Design durable transactional idempotency and access control, and post-commit
  reconciliation for retries, network failure and concurrency. Keep invoice
  numbering on its original authority.
- Test actual adapters, rollback, original backups and full restore on staging
  data; isolate production PWA service-worker scope; verify iPhone/desktop,
  offline/reconnect and browser storage behavior. No live publish/merge/migration
  before user approval.

## Verification

`node --check integration/bridge.mjs` and `node --test tests/bridge.test.mjs`.
22 synthetic tests passed locally, covering stable ID, replay, collision,
state transition, cost/usage validation, cancellation, no PII/stock copy and
backup/restore. These checks do not prove live app or browser compatibility.
