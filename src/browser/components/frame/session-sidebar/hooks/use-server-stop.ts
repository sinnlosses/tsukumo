// サーバを終える口。いつも確認を挟み、届かなかったことをサイドバーの下端に知らせる。

import { useState } from "react"

import { useSession } from "../../../../stores/session.ts"

/** 受けられたサーバは終わって接続が切れるので、`sending` からは届かなかったときだけ戻る。 */
type Stopping = "idle" | "confirming" | "sending" | "undelivered"

export type ServerStop = {
  readonly stopping: Stopping
  readonly request: () => void
  readonly send: () => void
  readonly cancel: () => void
}

export function useServerStop(): ServerStop {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const [stopping, setStopping] = useState<Stopping>("idle")

  const send = async (): Promise<void> => {
    setStopping("sending")
    const result = await dispatchAwaited((client) => client.sessionRegistry.stopServer())
    if (result.kind !== "ok") {
      setStopping("undelivered")
    }
  }

  return {
    stopping,
    request: () => {
      setStopping("confirming")
    },
    send: () => {
      void send()
    },
    cancel: () => {
      setStopping("idle")
    },
  }
}
