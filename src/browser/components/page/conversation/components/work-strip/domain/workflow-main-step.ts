// ワークフロースクリプトの図に出すメインの手順を、依頼の手順から引く。

import type { TurnStep } from "../../../../../../../shared/session/turn-step.ts"

/** 始まったときのフェーズがどれも `phaseIndexes` に入るメインの手順（古い順）。サブエージェントの中の手順とワークプランの前の手順は入らない。 */
export function workflowMainStepsOf(
  steps: readonly TurnStep[],
  phaseIndexes: readonly number[],
): readonly TurnStep[] {
  return steps.filter(
    (step) =>
      !step.nested &&
      step.phase.kind === "phase" &&
      step.phase.indexes.every((index) => phaseIndexes.includes(index)),
  )
}
