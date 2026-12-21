// サイドバーの行の操作と「全部止めて終わる」を、ページの入力・確認のダイアログ・操作の口への送りに振り分ける持ち主。
// 送っているあいだと答えの字を行の鍵ごとに持ち、受けられたら表示の形と作業ツリーの様子を読み直す。

import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type { RoomConfirmDialog } from "../domain/hub-dialog.ts"
import type { HubOperationReply, HubOperationRequest } from "../domain/hub-operation.ts"
import type { HubPageInput, RoomStatusEntry } from "../domain/hub-page.ts"
import {
  childSend,
  type HubRowAction,
  type HubRowSend,
  rowActionStep,
} from "../domain/hub-row-menu.ts"
import type { HubRowKey } from "../domain/hub-snapshot.ts"
import { bringRoomToFront, sendHubOperation } from "../stores/hub-request.ts"

/** 行の下に出す1行。`sending` のあいだ行のボタンを押せなくする。 */
export type HubRowResult =
  | { readonly kind: "sending"; readonly text: string }
  | { readonly kind: "replied"; readonly tone: "note" | "refused"; readonly text: string }

export type StopAllState =
  | { readonly kind: "idle" }
  | { readonly kind: "sending" }
  | { readonly kind: "stopped" }
  | { readonly kind: "refused"; readonly text: string }

export type HubOperationModel = {
  readonly rowResults: ReadonlyMap<HubRowKey, HubRowResult>
  readonly stopAll: StopAllState
  readonly onRowAction: (rowKey: HubRowKey, action: HubRowAction) => void
  readonly onConfirmRoom: (dialog: RoomConfirmDialog) => void
  readonly onStopAll: () => void
  /** 受けられた操作のあと。表示の形と作業ツリーの様子を読み直し、読み終えたら解ける。 */
  readonly onAccepted: () => Promise<void>
}

const CLOSE_DIALOG: HubPageInput = { kind: "dialog", dialog: { kind: "none" } }

export function useHubOperation(page: {
  readonly statuses: ReadonlyMap<number, RoomStatusEntry>
  readonly onInput: (input: HubPageInput) => void
}): HubOperationModel {
  const queryClient = useQueryClient()
  const [rowResults, setRowResults] = useState<ReadonlyMap<HubRowKey, HubRowResult>>(new Map())
  const [stopAll, setStopAll] = useState<StopAllState>({ kind: "idle" })

  const setRowResult = (rowKey: HubRowKey, result: HubRowResult | "none"): void => {
    setRowResults((current) => {
      const next = new Map(current)
      if (result === "none") {
        next.delete(rowKey)
      } else {
        next.set(rowKey, result)
      }
      return next
    })
  }

  const onAccepted = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["hub-snapshot"] }),
      queryClient.invalidateQueries({ queryKey: ["hub-worktree-states"] }),
    ])
  }

  const sendRow = async (rowKey: HubRowKey, row: HubRowSend): Promise<void> => {
    setRowResult(rowKey, { kind: "sending", text: row.sending })
    const reply = await send(row.request)
    if (reply.kind === "accepted" && row.reloads) {
      await onAccepted()
      setRowResult(rowKey, "none")
      return
    }
    setRowResult(rowKey, {
      kind: "replied",
      tone: reply.kind === "accepted" ? "note" : "refused",
      text: reply.text,
    })
    if (reply.kind === "refused") {
      void queryClient.invalidateQueries({ queryKey: ["hub-worktree-states"] })
    }
  }

  const stopHub = async (): Promise<void> => {
    setStopAll({ kind: "sending" })
    const reply = await send({ route: "stop-all" })
    setStopAll(
      reply.kind === "accepted" ? { kind: "stopped" } : { kind: "refused", text: reply.text },
    )
  }

  const bringToFront = async (rowKey: HubRowKey, port: number): Promise<void> => {
    setRowResult(rowKey, { kind: "sending", text: "" })
    try {
      const result = await bringRoomToFront(port, window.location.href)
      setRowResult(
        rowKey,
        result.kind === "brought"
          ? "none"
          : { kind: "replied", tone: "refused", text: result.reason },
      )
    } catch {
      // 届かなかったことは行の結果に出す。
      setRowResult(rowKey, { kind: "replied", tone: "refused", text: "ハブのサーバに届かなかった" })
    }
  }

  return {
    rowResults,
    stopAll,
    onRowAction: (rowKey, action) => {
      const step = rowActionStep(rowKey, action, page.statuses)
      switch (step.kind) {
        case "page":
          page.onInput(step.input)
          return
        case "bring-to-front":
          void bringToFront(rowKey, step.port)
          return
        case "send":
          void sendRow(rowKey, step)
          return
      }
    },
    onConfirmRoom: (dialog) => {
      page.onInput(CLOSE_DIALOG)
      void sendRow(dialog.rowKey, childSend(dialog.operation, dialog.child))
    },
    onStopAll: () => {
      page.onInput(CLOSE_DIALOG)
      void stopHub()
    },
    onAccepted,
  }
}

function send(request: HubOperationRequest): Promise<HubOperationReply> {
  return sendHubOperation(request, window.location.href)
}
