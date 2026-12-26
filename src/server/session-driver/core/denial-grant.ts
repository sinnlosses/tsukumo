// 自動判定の拒否と、一度だけの許可の印。セッション1つに1つ。
// 拒否は黙って控え、モデルが別の手で回避できずにお願いを申し出たときだけ画面へ知らせる。
// 利用者が許可したら、同じツール・同じ入力の次の1回だけを `canUseTool` で通す印を持つ。
//
// 拒否された呼び出しの入力は照合の鍵にだけ使い、イベント・ログ・ファイルへ写さない。

import { isPlainObject } from "remeda"

import type { Answer } from "../../../shared/session-driver/pending-ask.ts"
import {
  MAX_DENIAL_REASON_LENGTH,
  type PermissionDenial,
} from "../../../shared/session-driver/permission-denial.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import { clipWithEllipsis } from "../../../shared/utils/clip-text.ts"

/** 拒否された呼び出し1件（SDK の `PermissionDenied` フックの入力から取ったもの）。 */
export type DeniedCall = {
  readonly toolUseId: string
  readonly toolName: string
  readonly input: unknown
  readonly reason: string
  /** サブエージェントの中の呼び出しのときだけ、そのサブエージェントの id。 */
  readonly agentId?: string
}

/** PreToolUse で呼び出しを見た結果。`ask` は印と一致したので `canUseTool` へ回す。 */
export type CallReviewByGrant = "ask" | "pass"

export type DenialGrantHandlers = {
  readonly onEvent: (event: SessionEvent) => void
  /** モデルへ差し込みの発言を送り、送った発言の uuid を返す。 */
  readonly sendNotice: (text: string) => string
  /**
   * 申し出の無いままターンが終わった拒否の扱い。仕事は申し出のツールを持つので `drop`（回避できたものとして捨てる）、
   * 雑談は申し出のツールを持たないので `show`（ターンの終わりに出す）。
   */
  readonly unrequestedAtTurnEnd: "drop" | "show"
}

export type DenialGrants = {
  /**
   * 拒否を画面へ知らせずに控える。同じ鍵の答えていない拒否は下げる。サブエージェントの中の拒否は控えない。
   */
  readonly deny: (call: DeniedCall) => void
  /**
   * モデルが回避できずにお願いを申し出た。申し出は直前の拒否を指すので、控えている拒否のうち最後の1件だけを画面へ知らせ、
   * それより前の控えは回避できたものとして知らせずに捨てる。知らせたら `true`。
   */
  readonly request: () => boolean
  /**
   * 拒否に答える。`allow` は印を立てて許可を、`deny` は断ったことをモデルへ知らせる。
   * 知らない id・答えの種類が合わないときは何もせず `false`。
   */
  readonly answer: (id: string, answer: Answer) => boolean
  /**
   * PreToolUse に来た呼び出しを印と照らす。`inputs` は同じ呼び出しの入力の候補（Bash は書き換えの前と後）で、どれかが印と一致すれば当たり。
   * 当たったら印を消して `toolUseId` に通す控えを付け、`ask` を返す。
   * 外れても同じ鍵の答えていない拒否があれば下げる（打ち直しが分類器に回るので、結果は新しい拒否か実行になる）。
   */
  readonly review: (
    toolName: string,
    inputs: readonly unknown[],
    toolUseId: string,
  ) => CallReviewByGrant
  /** `canUseTool` に来た呼び出しに通す控えがあれば消して `true`。 */
  readonly takeArmed: (toolUseId: string) => boolean
  /**
   * ターンが終わった。申し出の無いまま控えていた拒否は `unrequestedAtTurnEnd` に従って捨てるか知らせる。
   * そのターンが受け取った入力に許可の知らせがあれば、まだ使われていない印を捨てる。
   */
  readonly finishTurn: (consumedInputUuids: readonly string[]) => void
  /** 拒否・印・控えを全て捨てる（セッションを閉じたとき）。 */
  readonly clear: () => void
}

/** 拒否1件と印の照合に使う鍵。 */
type CallKey = string

/** 控えた拒否1件。`shown` が偽のあいだは、まだ画面へ知らせていない。 */
type HeldDenial = {
  readonly key: CallKey
  readonly call: DeniedCall
  readonly shown: boolean
}

type Grant = { readonly noticeUuid: string }

/** {@link DenialGrants} を1つ作る。状態（答えていない拒否・印・通す控え）を持つのはここだけ。 */
export function createDenialGrants(handlers: DenialGrantHandlers): DenialGrants {
  const denials = new Map<string, HeldDenial>()
  const grants = new Map<CallKey, Grant>()
  const armed = new Set<string>()

  const drop = (id: string, denial: HeldDenial): void => {
    denials.delete(id)
    if (denial.shown) {
      handlers.onEvent({ kind: "permission-denial-settled", toolUseId: id })
    }
  }

  const settleSameKey = (keys: readonly CallKey[]): void => {
    for (const [id, denial] of denials) {
      if (keys.includes(denial.key)) {
        drop(id, denial)
      }
    }
  }

  const show = (id: string, denial: HeldDenial): void => {
    denials.set(id, { ...denial, shown: true })
    handlers.onEvent({ kind: "permission-denied", denial: denialOf(denial.call) })
  }

  return {
    deny: (call) => {
      if (call.agentId !== undefined) {
        return
      }
      const key = callKey(call.toolName, call.input)
      settleSameKey([key])
      denials.set(call.toolUseId, { key, call, shown: false })
    },

    request: () => {
      const held = [...denials].filter(([, denial]) => !denial.shown)
      const latest = held.at(-1)
      for (const [id] of held) {
        denials.delete(id)
      }
      if (latest === undefined) {
        return false
      }
      show(...latest)
      return true
    },

    answer: (id, answer) => {
      const denial = denials.get(id)
      if (denial === undefined || !denial.shown || answer.kind === "answers") {
        return false
      }
      drop(id, denial)
      if (answer.kind === "deny") {
        handlers.sendNotice(refusedNotice(denial.call))
        return true
      }
      grants.set(denial.key, { noticeUuid: handlers.sendNotice(allowedNotice(denial.call)) })
      return true
    },

    review: (toolName, inputs, toolUseId) => {
      const keys = inputs.map((input) => callKey(toolName, input))
      const granted = keys.find((key) => grants.has(key))
      if (granted !== undefined) {
        grants.delete(granted)
        armed.add(toolUseId)
        settleSameKey(keys)
        return "ask"
      }
      settleSameKey(keys)
      return "pass"
    },

    takeArmed: (toolUseId) => armed.delete(toolUseId),

    finishTurn: (consumedInputUuids) => {
      for (const [id, denial] of denials) {
        if (denial.shown) {
          continue
        }
        if (handlers.unrequestedAtTurnEnd === "drop") {
          denials.delete(id)
        } else {
          show(id, denial)
        }
      }
      for (const [key, grant] of grants) {
        if (consumedInputUuids.includes(grant.noticeUuid)) {
          grants.delete(key)
        }
      }
    },

    clear: () => {
      denials.clear()
      grants.clear()
      armed.clear()
    },
  }
}

/** モデルがお願いを申し出るツールの説明。 */
export const PERMISSION_REQUEST_TOOL_DESCRIPTION =
  "自動判定に止められた呼び出しを別の手で回避できなかったときだけ、お願いしたい呼び出しを最後に実行し、その直後（ほかの止められる呼び出しより前）に呼ぶ。直前に止められた呼び出し1件を、画面の「一度だけ許可」「断る」のお願いに出す。回避できたときは呼ばない。"

/** お願いを申し出たときの返事。`shown` は画面へ知らせたか。 */
export function permissionRequestReply(shown: boolean): {
  readonly text: string
  readonly isError: boolean
} {
  if (!shown) {
    return {
      text: "お願いに出す拒否が無い（このターンで止められた呼び出しが無いか、もう打ち直したか、すでにお願いに出ている）。",
      isError: true,
    }
  }
  return {
    text: "直前に止められた呼び出しをお願いに出した。答えは <tsukumo-permission> で包まれた発言で届く。待つあいだに進められる作業が無ければ、`report` も本文も書かずにターンを終える。依頼は、答えが届いたあとの続きで作業を完了してから `report` で閉じる。",
    isError: false,
  }
}

/** transcript の `user` の文面が拒否への答えの知らせか。入力の記録の無い入力を、組み直しが利用者の依頼と見分ける手がかり。 */
export function isDenialNoticePrompt(raw: string): boolean {
  return NOTICE_PROMPT.test(raw.trim())
}

/**
 * ツール名と入力の鍵。入力はオブジェクトのキーを辞書順にそろえた JSON にする（キーの並びの違いで外れないように）。
 */
function callKey(toolName: string, input: unknown): CallKey {
  return `${toolName}\u0000${JSON.stringify(sortedKeys(input))}`
}

function sortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortedKeys)
  }
  if (!isPlainObject(value)) {
    return value
  }
  return Object.fromEntries(
    Object.keys(value)
      .toSorted()
      .map((key) => [key, sortedKeys(value[key])]),
  )
}

function denialOf(call: DeniedCall): PermissionDenial {
  return {
    toolUseId: call.toolUseId,
    toolName: call.toolName,
    reason: clipWithEllipsis(call.reason, MAX_DENIAL_REASON_LENGTH),
  }
}

const NOTICE_OPEN = "<tsukumo-permission>"
const NOTICE_CLOSE = "</tsukumo-permission>"
const NOTICE_PROMPT = /^<tsukumo-permission>\n[\s\S]*\n<\/tsukumo-permission>$/

/** 許可の知らせ。入力は含めない（会話の内容をこちらで書き写さない）。 */
function allowedNotice(call: DeniedCall): string {
  return wrapNotice([
    `利用者が、自動判定に止められた ${call.toolName} の呼び出しを一度だけ許可した。`,
    "止められたときと同じ入力でもう一度呼べば、確認なしで1回だけ通る。",
  ])
}

function refusedNotice(call: DeniedCall): string {
  return wrapNotice([
    `利用者は、自動判定に止められた ${call.toolName} の呼び出しを許可しなかった。`,
    "同じ呼び出しを打ち直さず、ほかの手で進めるか、できないことを伝えてほしい。",
  ])
}

function wrapNotice(lines: readonly string[]): string {
  return [NOTICE_OPEN, ...lines, NOTICE_CLOSE].join("\n")
}
