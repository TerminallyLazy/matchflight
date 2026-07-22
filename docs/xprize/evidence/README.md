# Competition evidence ledger

These CSVs are intentionally header-only. Add only real, primary-evidence-backed events. Keep customer names, email addresses, source text, credentials, invoice PDFs, and payment details outside the public repository. Use opaque IDs and a controlled private evidence index for judge review if permitted.

## Counting rules

- Internal team members, tests, bots, local fixture runs, and duplicate sessions are not external users.
- Interest, verbal intent, a request form, and an unsigned SOW are not revenue.
- Revenue is counted only after the chosen accounting policy's event occurs and the corresponding primary evidence is linked.
- Expenses must be attributable to this business and period; unrelated cloud or product spend is excluded.
- `evidence_ref` is an opaque pointer to a private receipt, invoice, consent record, or sanitized log—not a public secret or local filesystem path.
- Reconcile every headline number in the submission to these rows before recording the final video.

## Required final rollups

Every value below must be derived from the ledgers and linked to primary evidence before its submission marker is replaced:

- Arms-length earned revenue in USD for the full hackathon period and separately for May, June, July, and August 2026. Use `revenue-ledger.csv`, include only rows whose `relationship` is `arms_length`, and retain the original-currency receipt plus the documented USD conversion when applicable.
- Total costs in USD excluding marketing and customer acquisition, with a one-sentence description of what the costs cover. Use `expense-ledger.csv` rows whose `submission_bucket` is `operating_cost`.
- Marketing and customer-acquisition spend in USD, reported even when zero. Use `expense-ledger.csv` rows whose `submission_bucket` is `marketing_customer_acquisition`.
- Related-party earned revenue in USD, reported separately from arms-length revenue. Use `revenue-ledger.csv` rows whose `relationship` is `related_party`; do not include it in headline total revenue.
- Real-user evidence: unique individual-user count, a high-level `user_type` breakdown, and primary-evidence references for any customer feedback or testimonials. Derive these from `customer-evidence.csv`; never publish customer contact details in this repository.

Use one UTC reporting cutoff no later than the submission lock. August is a partial month through that cutoff; exclude later or projected events. Record the cutoff in the submission draft before calculating any rollup.

For non-USD rows, use one disclosed, auditable FX source. Record the rate as USD per one unit of the ledger currency, the UTC rate date matching the earned or incurred date, and an opaque evidence reference. Preserve the unrounded calculation and report each row's USD result to two decimal places using decimal half-up rounding. USD rows use a rate of `1`.

Assign one stable opaque `external_subject_id` to each real individual across channels. Count distinct IDs with at least one qualifying use by the reporting cutoff; repeated sessions, feedback events, and channel changes do not create additional users. Keep the private identity mapping and sharing consent outside this repository, referenced only by opaque evidence pointers.
