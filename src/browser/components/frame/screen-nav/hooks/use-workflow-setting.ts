// 設定のダイアログの「ワークフロー」の面のロジック。
// 面を開くたびにワークフローの設定を読み直し（`workflowSetting.read`）、並び・選択・コマンドの操作は下書きだけを変える。
// 保存で、下書きのある欄ごとに1回 `workflowSetting.set` で書き、返った値で描き直す（押した側へ先に倒さない）。
// 下書きはこのフックの状態なので、面を切り替える・ダイアログを閉じると黙って消える。

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRef, useState } from "react"

import { rpc } from "../../../../stores/rpc.ts"
import { useSession } from "../../../../stores/session.ts"
import {
  UNREACHABLE_MESSAGE,
  canSaveWorkflowDrafts,
  dirtyWorkflowFields,
  failureAfterSave,
  workflowDraftChange,
  workflowFieldWrites,
  workflowSettingSections,
  workflowUnavailableMessage,
  type FieldWrite,
  type SaveOutcome,
  type ScreenNavWorkflowSettingDraftChange,
  type ScreenNavWorkflowSettingSection,
  type SetFailure,
} from "../domain/workflow-setting-row.ts"
import type { WorkflowPendingSave } from "./workflow-draft-store.ts"

export type {
  ScreenNavWorkflowSettingChoiceRow,
  ScreenNavWorkflowSettingCommandRow,
  ScreenNavWorkflowSettingDraftChange,
  ScreenNavWorkflowSettingFoldedRow,
  ScreenNavWorkflowSettingReadonlyRow,
  ScreenNavWorkflowSettingRow,
  ScreenNavWorkflowSettingSection,
  ScreenNavWorkflowSettingStep,
  ScreenNavWorkflowSettingStepsRow,
} from "../domain/workflow-setting-row.ts"

type ScreenNavWorkflowSetting =
  | { readonly kind: "loading" }
  /** 手続きそのものが返らなかった。 */
  | { readonly kind: "unreachable"; readonly message: string }
  /** 欄を出せない。`message` は何が無いかの1文。 */
  | {
      readonly kind: "unavailable"
      /** `.tw/config.toml` の絶対パス。 */
      readonly configPath: string
      readonly message: string
    }
  | {
      readonly kind: "available"
      /** `.tw/config.toml` の絶対パス。 */
      readonly configPath: string
      readonly sections: readonly ScreenNavWorkflowSettingSection[]
      readonly change: ScreenNavWorkflowSettingDraftChange
      readonly onSave: () => void
      /** 書いて、書けたかを返す。書いている最中なら、その保存の約束を返し、2本目は起こさない。 */
      readonly saveAndWait: () => Promise<boolean>
      /** 書いている最中の保存。 */
      readonly pendingSave: () => WorkflowPendingSave
      /** 下書きのある欄の数。 */
      readonly draftCount: number
      readonly onCancel: () => void
      /** 偽のあいだ「保存」は押せない（空のコマンドが下書きにある）。 */
      readonly canSave: boolean
      /** 書いている最中は操作させない。 */
      readonly busy: boolean
    }

export const WORKFLOW_SETTING_READ_QUERY = rpc.workflowSetting.read.queryOptions({
  retry: false,
  // 読む側は開いているあいだだけマウントされるので、開くたびに `tw` を打ち直して `.tw/config.toml` の今を読む。
  staleTime: 0,
  // signal を渡すと、閉じて最後の購読が外れた時点で読み込みが中断される。
  queryFn: () => rpc.workflowSetting.read.call(),
})

export function useWorkflowSetting(): ScreenNavWorkflowSetting {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const queryClient = useQueryClient()
  const query = useQuery(WORKFLOW_SETTING_READ_QUERY)
  const [drafts, setDrafts] = useState<ReadonlyMap<string, readonly string[]>>(new Map())
  const [textDrafts, setTextDrafts] = useState<ReadonlyMap<string, string>>(new Map())
  const [failure, setFailure] = useState<SetFailure>({ kind: "none" })
  const inFlight = useRef<WorkflowPendingSave>({ kind: "idle" })
  const mutation = useMutation({
    mutationFn: async (writes: readonly FieldWrite[]): Promise<SaveOutcome> => {
      for (const write of writes) {
        const sent = await dispatchAwaited((client) => client.workflowSetting.set(write))
        if (sent.kind !== "ok") {
          return { kind: "unsent" }
        }
        const result = sent.value
        if (result.kind === "failed") {
          return result
        }
        queryClient.setQueryData(rpc.workflowSetting.read.queryKey(), result.view)
      }
      return { kind: "saved" }
    },
    onSuccess: (result, writes) => {
      if (result.kind === "saved") {
        setDrafts(new Map())
        setTextDrafts(new Map())
        setFailure({ kind: "none" })
        return
      }
      setFailure(failureAfterSave(result, writes))
    },
  })

  if (query.data === undefined) {
    return query.isError
      ? { kind: "unreachable", message: UNREACHABLE_MESSAGE }
      : { kind: "loading" }
  }
  const view = query.data
  if (view.kind === "unavailable") {
    return {
      kind: "unavailable",
      configPath: view.repository.configPath,
      message: workflowUnavailableMessage(view),
    }
  }
  const fields = view.sections.flatMap((section) => section.fields)
  const dirtyFields = dirtyWorkflowFields(fields, drafts, textDrafts)
  const writes = workflowFieldWrites(dirtyFields, drafts, textDrafts)
  const saveAndWait = (): Promise<boolean> => {
    if (inFlight.current.kind === "saving") {
      return inFlight.current.saved
    }
    if (writes.length === 0) {
      return Promise.resolve(true)
    }
    const saving = mutation
      .mutateAsync(writes)
      .then((outcome) => outcome.kind === "saved")
      .catch(() => false)
      .finally(() => {
        inFlight.current = { kind: "idle" }
      })
    inFlight.current = { kind: "saving", saved: saving }
    return saving
  }
  return {
    kind: "available",
    configPath: view.repository.configPath,
    sections: workflowSettingSections(view.sections, drafts, textDrafts, failure, {
      setSteps: (key, next) => {
        setDrafts((previous) => new Map(previous).set(key, next))
      },
      setText: (key, next) => {
        setTextDrafts((previous) => new Map(previous).set(key, next))
      },
    }),
    change: workflowDraftChange(dirtyFields, drafts),
    onSave: () => {
      void saveAndWait()
    },
    saveAndWait,
    pendingSave: () => inFlight.current,
    draftCount: dirtyFields.length,
    onCancel: () => {
      setDrafts(new Map())
      setTextDrafts(new Map())
      setFailure({ kind: "none" })
    },
    canSave: canSaveWorkflowDrafts(dirtyFields, textDrafts),
    busy: mutation.isPending,
  }
}
