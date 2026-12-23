// 設定のダイアログの「ワークフロー」の面のロジック。
// 面を開くたびにワークフローの設定を読み直し（`workflowSetting.read`）、並び・選択・コマンドの操作は下書きだけを変える。
// 開いたままタブが見える状態に戻ったとき・窓にフォーカスが戻ったときも読み直す（下書きのある欄は下書きのまま）。
// 保存は直前に読み直し、下書きを始めた時点から値が変わった欄があれば1欄も書かずに知らせる。
// 食い違いが無ければ、下書きのある欄ごとに1回 `workflowSetting.set` で書き、返った値で描き直す（押した側へ先に倒さない）。
// 下書きはこのフックの状態なので、面を切り替える・ダイアログを閉じると黙って消える。

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRef, useState } from "react"

import { useEventListener } from "../../../../hooks/use-event-listener.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { useSession } from "../../../../stores/session.ts"
import type {
  FieldValue,
  FieldWrite,
  SaveOutcome,
  ScreenNavWorkflowSettingDraftChange,
  ScreenNavWorkflowSettingSection,
  SetFailure,
} from "../domain/workflow-setting-row-type.ts"
import {
  UNREACHABLE_MESSAGE,
  workflowSettingSections,
  workflowUnavailableMessage,
} from "../domain/workflow-setting-row.ts"
import {
  canSaveWorkflowDrafts,
  conflictingWorkflowFields,
  dirtyWorkflowFields,
  failureAfterSave,
  workflowDraftChange,
  workflowFieldWrites,
} from "../domain/workflow-setting-save.ts"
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
} from "../domain/workflow-setting-row-type.ts"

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
  // フォーカス・可視状態の読み直しは、保存の最中を除くため hook 側で自前で受ける。
  refetchOnWindowFocus: false,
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
  // 欄の下書きを始めたときの今の値。保存の直前に読み直した値と比べる。
  const [baselines] = useState(() => new Map<string, FieldValue>())
  const startDraft = (key: string): void => {
    if (baselines.has(key)) {
      return
    }
    const data = queryClient.getQueryData(WORKFLOW_SETTING_READ_QUERY.queryKey)
    const field =
      data?.kind === "available"
        ? data.sections.flatMap((section) => section.fields).find((item) => item.key === key)
        : undefined
    if (field !== undefined) {
      baselines.set(key, field.current)
    }
  }
  const mutation = useMutation({
    mutationFn: async (writes: readonly FieldWrite[]): Promise<SaveOutcome> => {
      // 読めないときは比べる相手が無いので、そのまま書く（書けなければ書く側が断る）。
      const fresh = await queryClient.fetchQuery(WORKFLOW_SETTING_READ_QUERY).catch(() => undefined)
      if (fresh?.kind === "available") {
        const fields = conflictingWorkflowFields(
          fresh.sections.flatMap((section) => section.fields),
          baselines,
          writes,
        )
        if (fields.length > 0) {
          return { kind: "conflict", fields }
        }
      }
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
        baselines.delete(write.key)
      }
      return { kind: "saved" }
    },
    onSuccess: (result, writes) => {
      if (result.kind === "conflict") {
        for (const { key, current } of result.fields) {
          baselines.set(key, current)
        }
      }
      if (result.kind === "saved") {
        baselines.clear()
        setDrafts(new Map())
        setTextDrafts(new Map())
        setFailure({ kind: "none" })
        return
      }
      setFailure(failureAfterSave(result, writes))
    },
  })

  // 窓にフォーカスが戻ったとき・見える状態に戻ったとき。どちらも保存の最中は読み直さない。
  const refetchUnlessSaving = (): void => {
    if (!mutation.isPending) {
      void queryClient.invalidateQueries({ queryKey: WORKFLOW_SETTING_READ_QUERY.queryKey })
    }
  }
  useEventListener(window, "focus", refetchUnlessSaving)
  useEventListener(document, "visibilitychange", () => {
    if (!document.hidden) {
      refetchUnlessSaving()
    }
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
        startDraft(key)
        setDrafts((previous) => new Map(previous).set(key, next))
      },
      setText: (key, next) => {
        startDraft(key)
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
      baselines.clear()
      setDrafts(new Map())
      setTextDrafts(new Map())
      setFailure({ kind: "none" })
    },
    canSave: canSaveWorkflowDrafts(dirtyFields, textDrafts),
    busy: mutation.isPending,
  }
}
