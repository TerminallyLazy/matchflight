import type { EvidenceMapProposal } from "./evidence-ops-contracts.js";

export type EvidenceOpsMilestone =
  | {
      type: "mapper.completed";
      mapper: Omit<EvidenceMapProposal, "map">;
    }
  | {
      type: "graph.validated";
      outputCount: number;
      edgeCount: number;
    }
  | {
      type: "revision.applied";
      retractedOutputCount: number;
    };

export type EvidenceOpsMilestoneObserver = (
  milestone: EvidenceOpsMilestone,
) => void;
