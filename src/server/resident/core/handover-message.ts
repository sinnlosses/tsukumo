// 起こし直しで、動いているサーバ（前のサーバ）と後継のサーバが IPC で交わす文と、その受け口。
// 起動トークンはここだけを通す。引数と環境に置くと、同じマシンのほかのプロセスから読める。

import { z } from "zod"

const successorMessageSchema = z.discriminatedUnion("kind", [
  /** 起動の前提を確かめ、組み立てまで終えた。 */
  z.object({ kind: z.literal("prepared") }),
  /** 待ち受けの直前まで組み、ハンドルを受け取ったその場で待ち受けられる。 */
  z.object({ kind: z.literal("accepting") }),
  z.object({ kind: z.literal("listening") }),
  /** `reason` は定型文だけ。 */
  z.object({ kind: z.literal("failed"), reason: z.string() }),
])

const predecessorMessageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("adopt"), token: z.string().min(1) }),
  /** 待ち受けのハンドルを添える。 */
  z.object({ kind: z.literal("listener") }),
])

export type SuccessorMessage = z.infer<typeof successorMessageSchema>
export type PredecessorMessage = z.infer<typeof predecessorMessageSchema>

/** 前のサーバが、後継の「準備完了」を待つ上限。 */
export const PREPARATION_TIMEOUT_MS = 30_000
/** 「準備完了」から「待ち受けた」までの上限。 */
export const TAKEOVER_TIMEOUT_MS = 10_000

export type HandoverInbox<Message extends { readonly kind: string }, Handle> = {
  /** 次の文を待つ。`kind` でない文・読めない文・切断・時間切れのどれかが先に来ると投げ、以後も同じ理由で投げる。 */
  readonly next: <Kind extends Message["kind"]>(
    kind: Kind,
    deadline: AbortSignal,
  ) => Promise<{
    readonly message: Extract<Message, { readonly kind: Kind }>
    readonly handle?: Handle
  }>
  readonly deliver: (raw: unknown, handle?: Handle) => void
  /** 相手が居なくなった。 */
  readonly close: (reason: string) => void
}

export function createSuccessorInbox(): HandoverInbox<SuccessorMessage, never> {
  return createInbox(successorMessageSchema)
}

export function createPredecessorInbox<Handle>(): HandoverInbox<PredecessorMessage, Handle> {
  return createInbox(predecessorMessageSchema)
}

type InboxPhase<Message, Handle> =
  | { readonly kind: "idle" }
  | {
      readonly kind: "waiting"
      /** 待っている文なら受け取って true。 */
      readonly accept: (message: Message, handle?: Handle) => boolean
      readonly fail: (reason: string) => void
    }
  | { readonly kind: "closed"; readonly reason: string }

function createInbox<Message extends { readonly kind: string; readonly reason?: string }, Handle>(
  schema: z.ZodType<Message>,
): HandoverInbox<Message, Handle> {
  let phase: InboxPhase<Message, Handle> = { kind: "idle" }

  const close = (reason: string): void => {
    const closing = phase
    if (closing.kind === "closed") {
      return
    }
    phase = { kind: "closed", reason }
    if (closing.kind === "waiting") {
      closing.fail(reason)
    }
  }

  const giveUp = (): void => {
    close("時間のうちに進まなかった")
  }

  return {
    next: (kind, deadline) => {
      if (phase.kind === "closed") {
        return Promise.reject(new Error(phase.reason))
      }
      const waiting = Promise.withResolvers<{
        readonly message: Extract<Message, { readonly kind: typeof kind }>
        readonly handle?: Handle
      }>()
      phase = {
        kind: "waiting",
        accept: (message, handle) => {
          if (!isKind(message, kind)) {
            return false
          }
          deadline.removeEventListener("abort", giveUp)
          waiting.resolve({ message, handle })
          return true
        },
        fail: (reason) => {
          deadline.removeEventListener("abort", giveUp)
          waiting.reject(new Error(reason))
        },
      }
      if (deadline.aborted) {
        giveUp()
      } else {
        deadline.addEventListener("abort", giveUp, { once: true })
      }
      return waiting.promise
    },
    deliver: (raw: unknown, handle) => {
      const parsed = schema.safeParse(raw)
      if (!parsed.success) {
        close("読めない文が届いた")
        return
      }
      const waiting = phase
      if (waiting.kind === "waiting" && waiting.accept(parsed.data, handle)) {
        phase = { kind: "idle" }
        return
      }
      close(parsed.data.reason ?? "順に合わない文が届いた")
    },
    close,
  }
}

function isKind<Message extends { readonly kind: string }, Kind extends Message["kind"]>(
  message: Message,
  kind: Kind,
): message is Extract<Message, { readonly kind: Kind }> {
  return message.kind === kind
}
