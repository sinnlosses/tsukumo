// 設定のダイアログを閉じる・ページを移る前に、ワークフローの未保存の下書きの確認を挟む状態。

import { useRef, useState } from "react"

import { useSettingsRequest } from "../../../../stores/settings-request.ts"
import { useWorkflowDraft, type WorkflowPendingSave } from "./workflow-draft-store.ts"

type DraftTarget = { readonly kind: "close" } | { readonly kind: "face"; readonly key: string }

type DraftPending = DraftTarget | { readonly kind: "none" }

export type DraftGuard = {
  readonly draftCount: number
  readonly pending: DraftPending
  /** × ・Esc・背景の押下の口。確認が出ているあいだは確認をやめて面へ戻る。 */
  readonly requestClose: () => void
  /** 画面が替わったときの口。確認が出ていても畳まず、閉じる確認に替える。 */
  readonly requestCloseOnScreenChange: () => void
  readonly requestFace: (key: string) => void
  readonly onDiscard: () => void
  readonly onSave: () => void
  readonly canSave: boolean
}

/**
 * 閉じる・ページを移るの口を1つにまとめ、ワークフローに未保存の下書きがあれば確認を挟む。
 * `defaultFaceKey` は、まだ面を選んでいないときに開いている面。
 */
export function useDraftGuard(close: () => void, defaultFaceKey: string): DraftGuard {
  const entry = useWorkflowDraft((state) => state.entry)
  const selectFace = useSettingsRequest((state) => state.selectFace)
  const selectedKey = useSettingsRequest((state) => state.faceKey)
  const [pending, setPending] = useState<DraftPending>({ kind: "none" })
  const waitingTarget = useRef<DraftPending>({ kind: "none" })
  const draftCount = entry?.count ?? 0

  function proceed(target: DraftTarget): void {
    setPending({ kind: "none" })
    if (target.kind === "close") {
      close()
    } else {
      selectFace(target.key)
    }
  }
  async function proceedAfterSaving(saving: Promise<boolean>): Promise<void> {
    const saved = await saving
    const last = waitingTarget.current
    waitingTarget.current = { kind: "none" }
    if (saved && last.kind !== "none") {
      proceed(last)
    }
  }
  function request(target: DraftTarget): void {
    const running: WorkflowPendingSave =
      entry === undefined ? { kind: "idle" } : entry.pendingSave()
    if (running.kind === "saving") {
      // 書いている最中は確認を出さず、書けたあとに最後の要求へ進む。断られたら面に残る。
      const waiting = waitingTarget.current.kind !== "none"
      waitingTarget.current = target
      if (!waiting) {
        void proceedAfterSaving(running.saved)
      }
      return
    }
    if (draftCount === 0) {
      proceed(target)
    } else {
      setPending(target)
    }
  }
  async function saveThenProceed(save: () => Promise<boolean>, target: DraftTarget): Promise<void> {
    if (await save()) {
      proceed(target)
    } else {
      setPending({ kind: "none" })
    }
  }

  return {
    draftCount,
    pending,
    canSave: entry?.canSave ?? true,
    requestClose: () => {
      if (pending.kind === "none") {
        request({ kind: "close" })
      } else {
        setPending({ kind: "none" })
      }
    },
    requestCloseOnScreenChange: () => {
      request({ kind: "close" })
    },
    requestFace: (key) => {
      if (key !== (selectedKey ?? defaultFaceKey)) {
        request({ kind: "face", key })
      }
    },
    onDiscard: () => {
      if (pending.kind !== "none") {
        proceed(pending)
      }
    },
    onSave: () => {
      if (pending.kind !== "none" && entry !== undefined) {
        void saveThenProceed(entry.save, pending)
      }
    },
  }
}
