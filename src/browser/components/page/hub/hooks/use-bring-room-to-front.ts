// マスの頭の「元のタブへ」。外の部屋のタブを前に出すようハブのサーバに頼み、出せなかった理由を最後に押したマスに添える。

import { useMutation } from "@tanstack/react-query"

import { bringRoomToFront } from "../stores/hub-request.ts"

/** 最後に押したマスの様子。前に出せたら何も添えない。 */
export type BringToFrontState =
  | { readonly kind: "idle" }
  | { readonly kind: "sending"; readonly port: number }
  | { readonly kind: "failed"; readonly port: number; readonly reason: string }

export type BringToFrontModel = {
  readonly state: BringToFrontState
  readonly onBring: (port: number) => void
}

export function useBringRoomToFront(): BringToFrontModel {
  const mutation = useMutation({
    mutationFn: (port: number) => bringRoomToFront(port, window.location.href),
  })
  const port = mutation.variables
  const state: BringToFrontState =
    port === undefined
      ? { kind: "idle" }
      : mutation.isPending
        ? { kind: "sending", port }
        : mutation.isError
          ? { kind: "failed", port, reason: "ハブのサーバに届かなかった" }
          : mutation.data?.kind === "failed"
            ? { kind: "failed", port, reason: mutation.data.reason }
            : { kind: "idle" }
  return {
    state,
    onBring: (pressed) => {
      mutation.mutate(pressed)
    },
  }
}
