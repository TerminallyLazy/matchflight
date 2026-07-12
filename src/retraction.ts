import type { AgentOutput } from "./contracts.js";

export function findTransitiveDependentOutputs(
  outputs: Iterable<AgentOutput>,
  sourceIdentity: string,
): AgentOutput[] {
  const allOutputs = [...outputs];
  const impactedIds = new Set(
    allOutputs
      .filter(
        (output) =>
          output.status === "active" && output.dependencies.includes(sourceIdentity),
      )
      .map((output) => output.outputId),
  );
  let changed = true;
  while (changed) {
    changed = false;
    for (const output of allOutputs) {
      if (
        output.status === "active" &&
        !impactedIds.has(output.outputId) &&
        output.parentOutputIds.some((parentId) => impactedIds.has(parentId))
      ) {
        impactedIds.add(output.outputId);
        changed = true;
      }
    }
  }
  return allOutputs.filter((output) => impactedIds.has(output.outputId));
}
