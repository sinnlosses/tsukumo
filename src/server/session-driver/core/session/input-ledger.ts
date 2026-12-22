// 入力の記録。tsukumo が送った入力の種類と、ターンの終わり方を、送った `SDKUserMessage` の `uuid` を鍵に持つ。
// transcript には種類（依頼・脇の話・進みの差し込み・拒否への答えの知らせ）も、ターンの終わり方（`result`）も残らないので、組み直しはここを引く。
// 持つのは uuid・種類・終わり方だけで、本文は持たない。

import { isPlainObject } from "remeda"
import { z } from "zod"

import type { TurnOutcome } from "../../../../shared/session-driver/turn-failure.ts"
import {
  replyTargetKeySchema,
  type ReplyTargetKey,
} from "../../../../shared/session/reply-target.ts"
import type { SessionId } from "../../../../shared/session/session-id.ts"

/** 記録に残す入力の種類。 */
export type LedgeredInputKind =
  | "request"
  | "aside"
  | "resent-request"
  | "progress-nudge"
  | "denial-notice"

const LEDGERED_INPUT_KINDS = [
  "request",
  "aside",
  "resent-request",
  "progress-nudge",
  "denial-notice",
] as const satisfies readonly LedgeredInputKind[]

const turnOutcomeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("completed") }),
  z.object({ kind: z.literal("interrupted") }),
  z.object({
    kind: z.literal("failed"),
    cause: z.object({ kind: z.enum(["api-error", "max-turns", "max-budget", "execution-error"]) }),
  }),
]) satisfies z.ZodType<TurnOutcome>

/**
 * 記録の1行。
 * `input` は送った入力1件の種類、`turn-end` はターン1つの終わり方で、`uuids` はそのターンに結べる鍵
 * （ターンが受け取った入力の uuid と、ターンの最後のメインの `assistant` の uuid）。
 */
export const inputLedgerLineSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("input"),
    uuid: z.guid(),
    input: z.enum(LEDGERED_INPUT_KINDS),
    // 指した所の鍵だけ。字（`label`）は記録に書かず、transcript の包みから読む。
    target: replyTargetKeySchema.optional(),
  }),
  z.object({
    kind: z.literal("turn-end"),
    uuids: z.array(z.guid()).min(1),
    outcome: turnOutcomeSchema,
  }),
])

export type InputLedgerLine = Readonly<z.infer<typeof inputLedgerLineSchema>>

/** 記録から引いたターン1つ。同じターンに結べる鍵は同じものを返す。 */
export type LedgeredTurn = { readonly outcome: TurnOutcome }

/** 記録から引いた入力1件。`target` は指した所の鍵（字は持たない）。 */
export type LedgeredInput = {
  readonly kind: LedgeredInputKind
  readonly target?: ReplyTargetKey
}

/** 組み直しが引く記録。 */
export type InputLedger = {
  readonly inputOf: (uuid: string) => LedgeredInput | undefined
  readonly turnOf: (uuid: string) => LedgeredTurn | undefined
}

/** 記録の無いセッションの記録。何も引けない。 */
export const EMPTY_INPUT_LEDGER: InputLedger = {
  inputOf: () => undefined,
  turnOf: () => undefined,
}

/** 読んだ記録の行を、引ける形にする。同じ鍵が2度出たら後の行を採る。 */
export function inputLedgerOf(lines: readonly InputLedgerLine[]): InputLedger {
  const inputs: ReadonlyMap<string, LedgeredInput> = new Map(
    lines.flatMap((line) =>
      line.kind === "input"
        ? [
            [
              line.uuid,
              line.target === undefined
                ? { kind: line.input }
                : { kind: line.input, target: line.target },
            ] as const,
          ]
        : [],
    ),
  )
  const turns: ReadonlyMap<string, LedgeredTurn> = new Map(
    lines.flatMap((line) => {
      if (line.kind !== "turn-end") {
        return []
      }
      const turn: LedgeredTurn = { outcome: line.outcome }
      return line.uuids.map((uuid) => [uuid, turn] as const)
    }),
  )
  return {
    inputOf: (uuid) => inputs.get(uuid),
    turnOf: (uuid) => turns.get(uuid),
  }
}

/** ターンの終わりに書く記録。`sessionId` は `result` が運んだもの。 */
export type InputLedgerEntry = {
  readonly sessionId: SessionId
  readonly lines: readonly InputLedgerLine[]
}

/**
 * 駆動の側で記録を組む口。セッション1つに1つ。
 * 送ってから `result` が届くまで種類をメモリに預け、`result` で、そのターンが受け取った入力の分だけ記録の行にする。
 * 最初の依頼を送る時点ではセッションの ID がまだ分からないので、書くのは `result` のとき。
 */
export type InputLedgerIntake = {
  /** 送った入力1件の uuid と種類を預ける。 */
  readonly noteSent: (uuid: string, kind: LedgeredInputKind, target?: ReplyTargetKey) => void
  /** メインのメッセージを見せる（ターンの最後のメインの `assistant` の uuid を覚える）。 */
  readonly observe: (message: unknown) => void
  /** `result` と、それを畳んだ終わり方から記録の行を作る。ターンに結べる鍵が無ければ空。 */
  readonly finishTurn: (result: unknown, outcome: TurnOutcome) => readonly InputLedgerLine[]
  /**
   * 最後に `aside` として預けた入力を、`result` のターンが受け取ったか。
   * SDK は積んだ順に取り込むので、最後の1通が入っていればそれより前の補足メッセージも入っている。
   */
  readonly lastAsideConsumed: (result: unknown) => boolean
}

/** {@link InputLedgerIntake} を1つ作る。 */
export function createInputLedgerIntake(): InputLedgerIntake {
  let pending: ReadonlyMap<
    string,
    { readonly kind: LedgeredInputKind; readonly target?: ReplyTargetKey }
  > = new Map()
  let lastAssistant: string | undefined = undefined
  let lastAside: string | undefined = undefined

  return {
    noteSent: (uuid, kind, target) => {
      pending = new Map([...pending, [uuid, target === undefined ? { kind } : { kind, target }]])
      if (kind === "aside") {
        lastAside = uuid
      }
    },
    observe: (message) => {
      if (
        isPlainObject(message) &&
        message.type === "assistant" &&
        (message.parent_tool_use_id === null || message.parent_tool_use_id === undefined) &&
        typeof message.uuid === "string"
      ) {
        lastAssistant = message.uuid
      }
    },
    finishTurn: (result, outcome) => {
      const consumed = consumedInputUuids(result)
      const keys = lastAssistant === undefined ? consumed : [...consumed, lastAssistant]
      lastAssistant = undefined
      const inputs = consumed.flatMap((uuid): readonly InputLedgerLine[] => {
        const sent = pending.get(uuid)
        return sent === undefined
          ? []
          : [
              {
                kind: "input",
                uuid,
                input: sent.kind,
                ...(sent.target === undefined ? {} : { target: sent.target }),
              },
            ]
      })
      pending = new Map([...pending].filter(([uuid]) => !consumed.includes(uuid)))
      return keys.length === 0 ? [] : [...inputs, { kind: "turn-end", uuids: [...keys], outcome }]
    },
    lastAsideConsumed: (result) =>
      lastAside !== undefined && consumedInputUuids(result).includes(lastAside),
  }
}

/** `result` の `user_message_uuids`（無ければ `user_message_uuid`）。ターンが受け取った入力の uuid。 */
export function consumedInputUuids(result: unknown): readonly string[] {
  if (!isPlainObject(result)) {
    return []
  }
  if (Array.isArray(result.user_message_uuids)) {
    return result.user_message_uuids.filter((uuid): uuid is string => typeof uuid === "string")
  }
  return typeof result.user_message_uuid === "string" ? [result.user_message_uuid] : []
}
