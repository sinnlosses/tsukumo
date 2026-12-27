// サーバを起こし直す口。途切れるセッションがあるときだけ確認を挟み、引き継げなかった理由をサイドバーの下端に知らせる。

import { useState } from "react"

import { useSession } from "../../../../stores/session.ts"
import { useInterruptionAlert } from "./use-interruption-alert.ts"

type Restarting =
  | { readonly kind: "idle" | "confirming" | "requested" }
  /** 答えの前に接続が切れた。引き継いだサーバは答えずに切るので、繋がり直せば終わり。 */
  | { readonly kind: "cut" }
  | { readonly kind: "failed"; readonly reason: string }

export type ServerRestart = {
  readonly restarting: Restarting
  /** 頼んでから、失敗の答えが返るか繋がり直すまで。 */
  readonly inProgress: boolean
  readonly request: () => void
  readonly send: () => void
  readonly cancel: () => void
}

export function useServerRestart(): ServerRestart {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const connected = useSession((session) => session.connection === "open")
  const interruptionAlert = useInterruptionAlert("起こし直す")
  const [restarting, setRestarting] = useState<Restarting>({ kind: "idle" })

  const send = async (): Promise<void> => {
    setRestarting({ kind: "requested" })
    const result = await dispatchAwaited((client) => client.sessionRegistry.restartServer())
    setRestarting(
      result.kind === "ok" ? { kind: "failed", reason: result.value.reason } : { kind: "cut" },
    )
  }

  return {
    restarting,
    inProgress: restarting.kind === "requested" || (restarting.kind === "cut" && !connected),
    request: () => {
      if (interruptionAlert === "") {
        void send()
      } else {
        setRestarting({ kind: "confirming" })
      }
    },
    send: () => {
      void send()
    },
    cancel: () => {
      setRestarting({ kind: "idle" })
    },
  }
}
