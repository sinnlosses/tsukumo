// プログレスバーのいまの手順の一文。道具の手順は対象だけ、それ以外は「対象 に 動詞」か動詞だけの敬体で、手順の秒と添え書きを添える。
// 動詞の表は ADR 0062 の「末尾の行（いまの行）の文」と ADR 0070 の論点 2 が正。狭い画面のいまの行は `nowLineOf` が別に持つ。

import { isPlainObject } from "remeda"

import { summarizeToolInput } from "../../../../../../../shared/session-driver/tool-summary.ts"
import { recordTimeAt } from "../../../../../../../shared/session/session-record.ts"
import { formatElapsed } from "../../../../../../../shared/utils/elapsed-time.ts"
import { backgroundSummaryLabel } from "../../../../../../features/current-work/current-work-step.ts"
import { apiRetryNotice } from "../../../domain/api-error-label.ts"
import { pickWorkSource, type WorkActivitySource } from "../../../domain/work-source-pick.ts"

const DELEGATING = { particle: "に", verb: "任せています" }
const FALLBACK_DELEGATE = "委譲先"

// 道具の手順は対象（入力の要約）だけを出し、動詞は対象が引けないときにだけ言う。
const NOW_STEP_VERBS: Readonly<Record<string, string>> = {
  Read: "読んでいます",
  Grep: "探しています",
  Glob: "探しています",
  Edit: "書き換えています",
  MultiEdit: "書き換えています",
  NotebookEdit: "書き換えています",
  Write: "書いています",
  Bash: "走らせています",
  WebFetch: "調べています",
  WebSearch: "調べています",
}

/** 道具の手順の種類。文には出さず、対象の前の印で言う。 */
export type NowStepToolKind = "write" | "read" | "run"

const NOW_STEP_TOOL_KINDS: Readonly<Record<string, NowStepToolKind>> = {
  Edit: "write",
  MultiEdit: "write",
  NotebookEdit: "write",
  Write: "write",
  Read: "read",
  Grep: "read",
  Glob: "read",
  Bash: "run",
}

export type NowStepStatement =
  | { readonly kind: "asking" }
  | {
      readonly kind: "doing"
      /** 道具の手順なら道具の名前（文に出さず、手順の替わり目を見分ける）。道具でなければ空。 */
      readonly tool: string
      /** 対象の前に付ける種類。表に無い道具と、対象が引けず動詞で言う文は持たない。 */
      readonly toolKind?: NowStepToolKind
      readonly target: string
      /** 対象のあとのつなぎ（「を」「に」）。対象が無ければ空。 */
      readonly particle: string
      readonly verb: string
      /** 対象を等幅で組むか（道具の入力の要約と道具の名前）。 */
      readonly mono: boolean
      readonly elapsed: string
      /** 幅が足りないとき先に譲る添え書き（委譲の説明・再試行の回数）。 */
      readonly aside: string
      /** 再試行中の理由と待ち時間（`title` で読ませる）。再試行中でなければ空。 */
      readonly retryDetail: string
    }

export type Doing = Extract<NowStepStatement, { readonly kind: "doing" }>

const PLAIN = {
  tool: "",
  target: "",
  particle: "",
  mono: false,
  elapsed: "",
  aside: "",
  retryDetail: "",
} satisfies Omit<Doing, "kind" | "verb">

export function nowStepStatementOf(source: WorkActivitySource): NowStepStatement {
  const { now, cwd } = source
  const picked = pickWorkSource(source)
  switch (picked.kind) {
    case "asking":
      return { kind: "asking" }
    case "retrying":
      return {
        kind: "doing",
        ...PLAIN,
        target: "API の応答",
        particle: "を",
        verb: "待っています",
        aside: `${String(picked.trouble.attempt)}回目の再試行`,
        retryDetail: apiRetryNotice(picked.trouble).detail,
      }
    case "drafting":
      return { kind: "doing", ...PLAIN, verb: "レポートを書いています" }
    case "parallel":
      return {
        kind: "doing",
        ...PLAIN,
        target: `エージェント ${String(picked.count)} 件`,
        particle: "が",
        verb: "並んで動いています",
      }
    case "running": {
      const startedAt = recordTimeAt(picked.step.startedAt)
      return toolStatement({
        name: picked.step.name,
        input: picked.step.input,
        ...(cwd === undefined ? {} : { cwd }),
        ...(startedAt === undefined ? {} : { startedAt }),
        now,
      })
    }
    case "background-agent":
      return delegationStatement(
        picked.delegation === undefined
          ? { role: "", description: picked.task.description }
          : delegationOf(picked.delegation.input),
      )
    case "background-step":
      return toolStatement({
        name: picked.step.name,
        input: picked.step.input,
        cwd: picked.step.cwd,
        startedAt: picked.step.startedAt,
        now,
      })
    case "background-thinking":
      return picked.phaseName === ""
        ? {
            kind: "doing",
            ...PLAIN,
            target: backgroundSummaryLabel(source.backgroundTasks) ?? "",
            verb: "",
          }
        : {
            kind: "doing",
            ...PLAIN,
            target: picked.phaseName,
            particle: "を",
            verb: "進めています",
          }
    case "background-summary":
      return { kind: "doing", ...PLAIN, target: picked.label, verb: "" }
    case "thinking":
      return {
        kind: "doing",
        ...PLAIN,
        verb: picked.cleared ? "会話を片付けています" : "考えています",
      }
    default:
      return picked satisfies never
  }
}

/** 文の鍵。手順が替わったかを言う。秒と添え書きは含めない。 */
export function nowStepKeyOf(doing: Doing): string {
  return [doing.tool, doing.target, doing.particle, doing.verb].join("\u0000")
}

/**
 * 対象を、縮めてよい頭と縮めない最後の語に分ける。
 * 等幅の対象は、最後の空白の後ろ、空白が無ければ最後の `/` の後ろを最後の語にする。
 * 空白で分けたとき空白は頭にも最後の語にも含めず、`/` で分けたとき `/` は頭に残す。
 */
export function targetPartsOf(
  target: string,
  mono: boolean,
): { readonly head: string; readonly tail: string } {
  const whole = { head: target, tail: "" }
  if (!mono) {
    return whole
  }
  const space = target.lastIndexOf(" ")
  if (space >= 0) {
    return space === 0 || space === target.length - 1
      ? whole
      : { head: target.slice(0, space), tail: target.slice(space + 1) }
  }
  const slash = target.lastIndexOf("/")
  return slash < 0 || slash === target.length - 1
    ? whole
    : { head: target.slice(0, slash + 1), tail: target.slice(slash + 1) }
}

function toolStatement(tool: {
  readonly name: string
  readonly input: unknown
  readonly cwd?: string
  readonly startedAt?: number
  readonly now: number
}): Doing {
  const { name, input, cwd, startedAt, now } = tool
  const seconds =
    startedAt === undefined ? undefined : Math.max(0, Math.floor((now - startedAt) / 1000))
  const elapsed = seconds === undefined ? "" : formatElapsed(seconds)
  if (name === "Agent" || name === "Task") {
    return { ...delegationStatement(delegationOf(input)), elapsed }
  }
  const known = NOW_STEP_VERBS[name]
  const target = known === undefined ? name : summarizeToolInput(name, input, "drop", cwd)
  const toolKind = NOW_STEP_TOOL_KINDS[name]
  return {
    ...PLAIN,
    kind: "doing",
    tool: name,
    ...(toolKind === undefined || target === "" ? {} : { toolKind }),
    target,
    verb: target === "" ? (known ?? "") : "",
    mono: target !== "",
    elapsed,
  }
}

function delegationStatement(delegation: {
  readonly role: string
  readonly description: string
}): Doing {
  return {
    ...PLAIN,
    kind: "doing",
    target: delegation.role === "" ? FALLBACK_DELEGATE : delegation.role,
    particle: DELEGATING.particle,
    verb: DELEGATING.verb,
    aside: delegation.description,
  }
}

/** 委譲先の役（`subagent_type` の綴りのまま）と説明（`description`）。無い欄は空。 */
function delegationOf(input: unknown): { readonly role: string; readonly description: string } {
  if (!isPlainObject(input)) {
    return { role: "", description: "" }
  }
  const role = input["subagent_type"]
  const description = input["description"]
  return {
    role: typeof role === "string" ? role : "",
    description: typeof description === "string" ? description : "",
  }
}
