import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function read(relativePath: string): string {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}

describe("XPRIZE evidence contract", () => {
  it("keeps required financial and user rollups evidence-gated", () => {
    const evidenceGuide = read("docs/xprize/evidence/README.md");
    const submissionDraft = read("docs/xprize/submission-draft.md");

    for (const requiredRollup of [
      "May, June, July, and August 2026",
      "Total costs in USD excluding marketing and customer acquisition",
      "Marketing and customer-acquisition spend in USD",
      "Related-party earned revenue in USD",
      "unique individual-user count",
      "one UTC reporting cutoff",
      "one stable opaque `external_subject_id`",
      "FX source",
    ]) {
      expect(evidenceGuide).toContain(requiredRollup);
    }
    for (const marker of [
      "[TOTAL REVENUE USD UNPROVED]",
      "[REPORTING CUTOFF UTC UNPROVED]",
      "[FX SOURCE AND ROUNDING POLICY UNPROVED]",
      "[MAY 2026 REVENUE USD UNPROVED]",
      "[TOTAL COSTS USD UNPROVED]",
      "[MARKETING AND CUSTOMER ACQUISITION SPEND USD UNPROVED]",
      "[RELATED-PARTY REVENUE USD UNPROVED]",
      "[INDIVIDUAL USER COUNT UNPROVED]",
      "[CUSTOMER FEEDBACK OR TESTIMONIAL EVIDENCE UNPROVED]",
    ]) {
      expect(submissionDraft).toContain(marker);
    }
  });

  it("records the ledger dimensions needed to derive the final rollups", () => {
    expect(read("docs/xprize/evidence/revenue-ledger.csv")).toContain(
      "earned_at_utc,calendar_month_utc,customer_id,relationship",
    );
    expect(read("docs/xprize/evidence/revenue-ledger.csv")).toContain(
      "fx_rate_to_usd,fx_rate_date_utc,fx_evidence_ref,net_earned_usd",
    );
    expect(read("docs/xprize/evidence/expense-ledger.csv")).toContain(
      "incurred_at_utc,submission_bucket",
    );
    expect(read("docs/xprize/evidence/expense-ledger.csv")).toContain(
      "fx_rate_to_usd,fx_rate_date_utc,fx_evidence_ref,amount_usd",
    );
    expect(read("docs/xprize/evidence/customer-evidence.csv")).toContain(
      "external_subject_id,user_type",
    );
    expect(read("docs/xprize/evidence/customer-evidence.csv")).toContain(
      "sharing_consent_ref,evidence_ref,feedback_evidence_ref",
    );
  });
});
