# Competition evidence ledger

These CSVs are intentionally header-only. Add only real, primary-evidence-backed events. Keep customer names, email addresses, source text, credentials, invoice PDFs, and payment details outside the public repository. Use opaque IDs and a controlled private evidence index for judge review if permitted.

## Counting rules

- Internal team members, tests, bots, local fixture runs, and duplicate sessions are not external users.
- Interest, verbal intent, a request form, and an unsigned SOW are not revenue.
- Revenue is counted only after the chosen accounting policy's event occurs and the corresponding primary evidence is linked.
- Expenses must be attributable to this business and period; unrelated cloud or product spend is excluded.
- `evidence_ref` is an opaque pointer to a private receipt, invoice, consent record, or sanitized log—not a public secret or local filesystem path.
- Reconcile every headline number in the submission to these rows before recording the final video.
