// 起こし直しの、動いているサーバの側の段取り。確定と取りやめを決めるのはここだけ。
// 後継が待ち受けるまでは何も手放さず、失敗したら後継を止めて元のまま続ける。

import type { RestartFailure } from "../../../shared/contract/session-registry.ts"
import {
  type HandoverInbox,
  type PredecessorMessage,
  PREPARATION_TIMEOUT_MS,
  type SuccessorMessage,
  TAKEOVER_TIMEOUT_MS,
} from "./handover-message.ts"

/** 起動した後継のサーバ。 */
export type SuccessorServer<Listener> = {
  readonly next: HandoverInbox<SuccessorMessage, never>["next"]
  readonly send: (message: PredecessorMessage, listener?: Listener) => void
  /** すぐに止め、終わるまで待つ。 */
  readonly kill: () => Promise<void>
  readonly logPath: string
}

/** 後継へ渡すものと、渡したあとの終わり方。 */
type HandedServer<Listener> = {
  readonly token: string
  readonly listener: Listener
  /** 待ち受けを放し、開いている接続を切る。 */
  readonly closeView: () => void
  readonly beginShutdown: () => void
  readonly isStopping: () => boolean
}

type ServerHandoverPorts<Listener> = {
  /** 組み立て物がソースより古ければ作り直す。 */
  readonly refreshBundle: () => Promise<
    { readonly kind: "ok" } | { readonly kind: "failed"; readonly reason: string }
  >
  readonly launch: () => SuccessorServer<Listener>
  readonly seal: { readonly seal: () => Promise<void>; readonly unseal: () => void }
  /** セッションレジストリの保存を始め、止める口を返す。 */
  readonly startSaving: () => () => void
  readonly deadlineAfter: (milliseconds: number) => AbortSignal
}

export type ServerHandover<Listener> = {
  /** 後継へ引き継いで終わる。解決するのは引き継げなかったときだけで、そのときサーバは元のまま動いている。 */
  readonly restart: (server: HandedServer<Listener>) => Promise<RestartFailure>
  /** サーバの終了の始めに呼ぶ。確定していない後継を止め、いまのレジストリを保存して書くのをやめる。 */
  readonly stop: () => void
}

type HandoverPhase<Listener> =
  | { readonly kind: "serving" }
  | { readonly kind: "building" }
  | { readonly kind: "preparing"; readonly successor: SuccessorServer<Listener> }
  | { readonly kind: "sealed"; readonly successor: SuccessorServer<Listener> }
  | { readonly kind: "committed" }

const ALREADY_ENDING = "サーバは、もう起こし直しているか終わる途中"

export function createServerHandover<Listener>(
  ports: ServerHandoverPorts<Listener>,
): ServerHandover<Listener> {
  let phase: HandoverPhase<Listener> = { kind: "serving" }
  let stopSaving = ports.startSaving()

  const isSealed = (): boolean => phase.kind === "sealed"

  const handOver = async (server: HandedServer<Listener>): Promise<void> => {
    const built = await ports.refreshBundle()
    if (built.kind === "failed") {
      throw new Error(`画面を組み立てられなかった\n${built.reason}`)
    }
    if (server.isStopping()) {
      throw new Error(ALREADY_ENDING)
    }
    const successor = ports.launch()
    phase = { kind: "preparing", successor }
    try {
      await handOverTo(successor, server)
    } catch (error) {
      await successor.kill()
      throw new Error(
        `新しいサーバへ引き継げなかった（${describe(error)}）\nログ: ${successor.logPath}`,
        { cause: error },
      )
    }
  }

  const handOverTo = async (
    successor: SuccessorServer<Listener>,
    server: HandedServer<Listener>,
  ): Promise<void> => {
    await successor.next("prepared", ports.deadlineAfter(PREPARATION_TIMEOUT_MS))
    const deadline = ports.deadlineAfter(TAKEOVER_TIMEOUT_MS)
    phase = { kind: "sealed", successor }
    await before(deadline, ports.seal.seal())
    stopSaving()
    successor.send({ kind: "adopt", token: server.token })
    await successor.next("accepting", deadline)
    successor.send({ kind: "listener" }, server.listener)
    await successor.next("listening", deadline)
    if (server.isStopping()) {
      throw new Error(ALREADY_ENDING)
    }
  }

  return {
    restart: async (server) => {
      if (phase.kind !== "serving" || server.isStopping()) {
        return { reason: ALREADY_ENDING }
      }
      phase = { kind: "building" }
      try {
        await handOver(server)
      } catch (error) {
        if (isSealed() && !server.isStopping()) {
          stopSaving()
          stopSaving = ports.startSaving()
          ports.seal.unseal()
        }
        phase = { kind: "serving" }
        return { reason: describe(error) }
      }
      phase = { kind: "committed" }
      server.closeView()
      server.beginShutdown()
      return new Promise<never>(() => {})
    },
    stop: () => {
      if (phase.kind === "preparing" || phase.kind === "sealed") {
        void phase.successor.kill()
      }
      stopSaving()
    },
  }
}

function before(deadline: AbortSignal, done: Promise<void>): Promise<void> {
  const expired = Promise.withResolvers<void>()
  deadline.addEventListener(
    "abort",
    () => {
      expired.reject(new Error("加えている途中のセッションが、時間のうちに起きなかった"))
    },
    { once: true },
  )
  return Promise.race([done, expired.promise])
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : "原因不明"
}
