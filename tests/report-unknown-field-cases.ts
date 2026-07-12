export interface MutablePersistedReport extends Record<string, unknown> {
  counts: Record<string, unknown>;
  outputs: Array<Record<string, unknown> & { origin: string }>;
  receipts: Array<Record<string, unknown> & {
    proof: Record<string, unknown>;
    sourceReference: Record<string, unknown>;
  }>;
}

export interface ReportUnknownFieldCase {
  field: string;
  label: string;
  inject: (report: MutablePersistedReport) => void;
}

export const REPORT_UNKNOWN_FIELD_CASES: readonly ReportUnknownFieldCase[] = [
  {
    label: "report top level",
    field: "unboundReportField",
    inject: (report) => {
      report.unboundReportField = true;
    },
  },
  {
    label: "counts",
    field: "unboundCountField",
    inject: (report) => {
      report.counts.unboundCountField = 1;
    },
  },
  {
    label: "receipt",
    field: "unboundReceiptField",
    inject: (report) => {
      report.receipts[0]!.unboundReceiptField = true;
    },
  },
  {
    label: "receipt source reference",
    field: "unboundSourceReferenceField",
    inject: (report) => {
      report.receipts[0]!.sourceReference.unboundSourceReferenceField = true;
    },
  },
  {
    label: "receipt proof",
    field: "unboundProofField",
    inject: (report) => {
      report.receipts[0]!.proof.unboundProofField = true;
    },
  },
  {
    label: "external output",
    field: "unboundExternalOutputField",
    inject: (report) => {
      const output = report.outputs.find((candidate) =>
        candidate.origin === "external-agent"
      );
      if (!output) throw new Error("test report does not contain an external output");
      output.unboundExternalOutputField = true;
    },
  },
];
