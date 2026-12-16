# INCIRA V2.5 — Firebase integration contract

Existing production: orders.html V2.4.1. Preserve Cloudflare Workers order intake and central serial allocation. Firebase authentication is separate from the existing Worker admin authorization.

Migration requirements:
- Use the existing Firebase project incira-f36a9 and owner-only Firestore rules.
- Keep localStorage keys unchanged. Validate imported snapshots using unpack() and stockValid().
- First connection requires explicit selection of local upload or cloud restore. Export a local backup before restore.
- Use revision-checked Firestore transactions; never silently overwrite a newer remote revision. Offline edits remain local until explicit reconciliation.
- Include orders, products, events and stock ledger. Preserve central serial IDs; do not allocate them independently in Firebase.
- Reject oversized snapshots before writes; Firestore documents have a 1 MiB limit. Larger datasets require a chunked transactional manifest design before production.
- Test owner login, unauthorized access, two-device conflict, offline recovery, duplicate stock use, migration, and existing Worker operations.
- Do not publish to main before tests and owner acceptance.
