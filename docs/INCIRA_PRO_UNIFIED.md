# INCIRA PRO — unified workspace

## Scope and source of truth
- Primary coordination and candidate workspace: this existing `talalalshamsi/taraf` repository.
- Order administration: https://talalalshamsi.github.io/taraf/orders.html (current source `orders.html`, observed UI version V2.4.1); customer site stays unchanged.
- Production: https://jazzy-marshmallow-f9bc1b.netlify.app/ (existing Netlify deployment; source repository `talalalshamsi/print3d-calc`). Do not redirect users to a different origin just because its GitHub Pages URL exists.
- `workspace.html` is phase 1: Arabic RTL, one entry point, two live-app destinations. It performs no reads, writes, synchronization, migrations, or external network requests before navigation.
- The production code repository is not deleted or moved; keep it as a stable reference/rollback until a reviewed consolidation has passed. No changes to main, live deployments, access settings, cloud records or user storage in this candidate.

## Why actual data integration must be a separate phase
INCIRA admin stores local state using `incira.orders.v1.1` and can use the existing Cloudflare API; production uses separate browser-local application state for jobs, materials, spools, expenses, invoices, etc. Browser-local data is origin scoped. Moving the production application from Netlify to GitHub Pages before an export/import could appear to lose its existing data. The gateway deliberately preserves the original production URL.

## Next implementation stages
1. Review phase 1: check responsive navigation and confirm the exact app URLs on the user's device; review the draft PR independently.
2. Inventory both applications, snapshot source versions, create a consolidated staging copy of production under a single proposed workspace, with its service-worker scope isolated from the existing customer/admin routes.
3. Produce verified, versioned backups from both systems; test restores against synthetic fixtures only. Reconcile record IDs, currencies, dates, invoice numbering, duplicate customers and stock units. Preserve raw export and source provenance. No production import until the user approves the migration and validation results.
4. Build a reviewed integration contract: an INCIRA sales order may create a linked production job with a stable source-order ID; retry must be idempotent. Production may report cost, completion and usage; inventory depletion must have exactly one authority per item/movement. Keep pricing and invoicing under the sales order unless explicitly approved otherwise. No live syncing until the contract and permissions are tested.
5. Validate order creation through completion, invoice amounts, inventory reconciliation, backups/restores, offline/retry behavior, conflict handling, mobile PWA navigation and rollback. Only then consider publishing the consolidated experience. No paid services or account changes.

## Review status
- Static structural/security/mobile-readiness check after the user-supplied independent review: 13 assertions passed, including explicit unique link IDs, valid link destinations, the four iPhone safe-area CSS insets and standard font weights. Python test compilation also passed. The review's READY decision applied to the previous Phase 1 scope only, not to migration or deployment.
- Browser visual/interaction test blocked in the executor: Chromium launcher exists but its binary is missing. No iPhone device test performed. Complete these in independent review.
- Phase 1 is not a data merge and is not deployed. Review approval does not authorize publication of phase 2.
