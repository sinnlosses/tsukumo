// ワークフローの欄の下書きが今の値と違うかの判定。

import { isDeepEqual } from "remeda"

import type { WorkflowSettingField } from "../../../../../shared/workflow-setting/workflow-setting.ts"
import type { StepsDrafts, TextDrafts } from "./workflow-setting-row-type.ts"

export function isWorkflowFieldDirty(
  field: WorkflowSettingField,
  drafts: StepsDrafts,
  textDrafts: TextDrafts,
): boolean {
  if (field.kind === "readonly") {
    return false
  }
  if (field.kind === "steps") {
    const draft = drafts.get(field.key)
    return draft !== undefined && !isDeepEqual(draft, field.current)
  }
  const draft = textDrafts.get(field.key)
  return draft !== undefined && draft !== field.current
}
