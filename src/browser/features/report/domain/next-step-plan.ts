// レポートにすでにある欄（根の `nextSteps`・`Options`・`Claims`・`sessionRemaining`・`task.outcome`）から、末尾に並べる次の一手を作る。
// 下書きは入力欄へそのまま入るので、利用者が打つ依頼の文（命令形）で作る。状態を言う文（`sessionRemaining`）は札の字にだけ使い、下書きへ写さない。

import { taskStartRequest } from "../../../../shared/recommendation/recommendation-order.ts"
import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import { claimsInCertaintyOrder } from "../../../../shared/report/report-block-prose.ts"
import type { ReportTaskOutcome } from "../../../../shared/report/report-task.ts"
import type { SessionRemaining } from "../../../../shared/session/session-digest.ts"
import { favorOptionsOf } from "./favor-option-list.ts"

/** 次の一手の元になる、ステップの本文の外の欄。 */
export type NextStepsOrigin = {
  readonly sessionRemaining: SessionRemaining
  /** 吹き出しのおかえりが残りを声に出しているか。出していれば「続ける」（止めたレポートでは「再開する」）の札に残りを重ねない。 */
  readonly remainingVoiced?: boolean
  readonly outcome?: ReportTaskOutcome
  /** 着手できるタスクをおすすめの順に。タスクを終えたレポートだけが先頭から使う。 */
  readonly nextTasks?: readonly NextTaskCandidate[]
}

export type NextTaskCandidate = {
  readonly id: string
  readonly summary: string
  /** 終えたタスクに依存していた後続のタスクか。 */
  readonly followUp: boolean
}

/** 依頼の文（`sessionRemaining.request`）が無いときの「再開する」の下書き。 */
const RESUME_REQUEST = "止めたところから再開して。"

/** 「確かめる」の下書きの1行目。 */
const VERIFY_REQUEST = "次の点を確かめて。"

/** タスクを終えたあとに並べる後続のタスクの上限。 */
const MAX_FOLLOW_UP_TASKS = 3

/** 後続のタスクがこの件数に満たないとき、ほかの着手できるタスクで埋める件数。 */
const MAX_NEXT_TASKS = 2

export type NextStepAlternative = {
  readonly name: string
  /** 入力欄に足す下書き。 */
  readonly draft: string
}

/**
 * `alternative` は押すと案を選ぶ欄を開き、選んだ案の下書きを入れる。ほかは押すとそのまま `draft` を入れる。
 * `suggestion` は書き手が根の `nextSteps` で勧めた依頼で、種類の語は書き手が付けた `name`。
 * 札の字は `kindLabel`（種類の語）・`label`（主の字。`draft` の1行目）・`note`（添え書き。下書きの2行目以降、または続ける対象。無ければ空。「確かめる」は番号と確かめる点だけで、確かめ方は `draft` にだけ載せる）。
 */
export type NextStep =
  | {
      readonly kind: "resume" | "continue" | "verify"
      readonly kindLabel: string
      readonly label: string
      readonly note: string
      readonly draft: string
    }
  | {
      readonly kind: "suggestion"
      readonly kindLabel: string
      readonly label: string
      readonly note: string
      readonly draft: string
      /** 書き手が書いた、その依頼を推奨する理由の1文。空白だけの値は来ない。 */
      readonly reason?: string
    }
  | {
      readonly kind: "next-task"
      readonly taskId: string
      readonly kindLabel: string
      readonly label: string
      readonly note: string
      readonly draft: string
    }
  | {
      readonly kind: "alternative"
      readonly kindLabel: string
      readonly alternatives: readonly NextStepAlternative[]
    }

type DraftStep = Exclude<NextStep, { readonly kind: "alternative" }>

type NextStepSource = NextStepsOrigin & {
  readonly components: readonly A2uiReportComponent[]
}

type Suggestion = NonNullable<
  Extract<A2uiReportComponent, { readonly component: "Report" }>["nextSteps"]
>[number]

/**
 * `suggestion` と `next-task` 以外は種類ごとに最大1つ。並びは 再開する → 続ける → 書き手の勧め（書いた順） → 確かめる → 別の案で進める → 後続のタスク・次のタスク（タスクを終えたときだけ。件数は {@link nextTasksOf}）。元の欄が無い種類は出さない。
 * お願いの選択肢（`favorOptions`）があるレポートは、書き手が次の依頼を札で並べているので、次の一手を1つも作らない。
 * 止めたレポートに残りの作業があれば、「続ける」は「再開する」と同じ意味なので「再開する」の1枚にまとめ、下書きは依頼の文（`request`）があればその文、添え書きは残りにする。
 * 書き手の勧めのうち下書きが「続ける」（まとめた「再開する」）と同じものは、その札の代わりにその位置へ置く。
 * 書き手の勧めが `taskId` で指すタスクは、勧めがそのタスクの札の代わりになるので、後続のタスク・次のタスクに出さない。
 * 確かめていない検証の行は札にしない（確かめた結果を知らせるだけの依頼は、作業を進めない）。
 */
export function buildNextSteps(source: NextStepSource): readonly NextStep[] {
  if (favorOptionsOf(source.components).length > 0) {
    return []
  }
  const options = source.components.flatMap((component) =>
    component.component === "Options" ? component.items : [],
  )
  const claims = claimsInCertaintyOrder(
    source.components.flatMap((component) =>
      component.component === "Claims" ? component.items : [],
    ),
  )
  const steps: NextStep[] = []

  const remainingVoiced = source.remainingVoiced ?? false
  const continued = continueStepOf(source.sessionRemaining, remainingVoiced, options)
  const stopped = source.outcome === "stopped"
  const resumedWork =
    stopped && continued !== undefined
      ? resumedWorkOf(source.sessionRemaining, remainingVoiced)
      : undefined
  if (stopped && resumedWork === undefined) {
    steps.push(draftStep("resume", "再開する", RESUME_REQUEST, ""))
  }

  const suggested = suggestionsOf(source.components)
  const suggestions = suggested.map(suggestionStep)
  const suggestedTaskIds = new Set(
    suggested.flatMap((item) => {
      const taskId = item.taskId?.trim()
      return taskId === undefined || taskId === "" ? [] : [taskId]
    }),
  )
  const carried = resumedWork?.step ?? continued
  const echo = suggestions.find(
    (step) => step.draft === continued?.draft || step.draft === carried?.draft,
  )
  const lead =
    echo === undefined
      ? carried
      : { ...echo, note: [echo.note, resumedWork?.remaining].filter(Boolean).join("\n") }
  steps.push(...(lead === undefined ? [] : [lead]), ...suggestions.filter((step) => step !== echo))

  const uncertain = claims.filter((claim) => claim.certainty !== "confirmed")
  if (uncertain.length > 0) {
    const inferred = uncertain.filter((claim) => claim.certainty === "inferred").length
    const unverified = uncertain.length - inferred
    const total = uncertain.length
    const count =
      unverified > 0 && inferred > 0
        ? `${total} 件`
        : unverified === 0
          ? `推測 ${inferred} 件`
          : `未確認 ${unverified} 件`
    const points = uncertain.map((claim, index) => ({
      head: `${index + 1}. ${claim.claim}`,
      how: claim.howToVerify.trim(),
    }))
    const lines = points.flatMap(({ head, how }) =>
      how === "" ? [head] : [head, `   確かめ方: ${how}`],
    )
    steps.push({
      kind: "verify",
      kindLabel: `確かめる: ${count}`,
      label: VERIFY_REQUEST,
      note: points.map((point) => point.head).join("\n"),
      draft: [VERIFY_REQUEST, ...lines].join("\n"),
    })
  }

  const alternatives = options
    .filter((item) => item.verdict !== "adopt")
    .map((item) => ({ name: item.name, draft: `${quoted(item.name)}で進めて。` }))
  if (alternatives.length > 0) {
    steps.push({
      kind: "alternative",
      kindLabel: "別の案で進める",
      alternatives,
    })
  }

  if (source.outcome === "finished") {
    steps.push(
      ...nextTasksOf(source.nextTasks ?? [])
        .filter((task) => !suggestedTaskIds.has(task.id))
        .map(nextTaskStep),
    )
  }

  return steps
}

/** 後続のタスクを {@link MAX_FOLLOW_UP_TASKS} 件まで。{@link MAX_NEXT_TASKS} 件に満たなければ、ほかのタスクで埋める。 */
function nextTasksOf(candidates: readonly NextTaskCandidate[]): readonly NextTaskCandidate[] {
  const followUps = candidates.filter((task) => task.followUp).slice(0, MAX_FOLLOW_UP_TASKS)
  const others = candidates
    .filter((task) => !task.followUp)
    .slice(0, Math.max(MAX_NEXT_TASKS - followUps.length, 0))
  return [...followUps, ...others]
}

/** 根（Report）の nextSteps のうち、種類の語と依頼の文の両方があるもの。 */
function suggestionsOf(components: readonly A2uiReportComponent[]): readonly Suggestion[] {
  const root = components.find((part) => part.component === "Report")
  const items = root?.component === "Report" ? (root.nextSteps ?? []) : []
  return items.filter((item) => item.name.trim() !== "" && item.draft.trim() !== "")
}

function suggestionStep(item: Suggestion): DraftStep {
  const draft = item.draft.trim()
  const reason = item.reason?.trim()
  return {
    kind: "suggestion",
    kindLabel: item.name.trim(),
    ...labelAndNoteOf(draft, ""),
    draft,
    ...(reason === undefined || reason === "" ? {} : { reason }),
  }
}

/** 主の字は送る依頼の文。題は2行目に添え、下見と依頼の両方で何のタスクかが読めるようにする。 */
function nextTaskStep(task: NextTaskCandidate): NextStep {
  const request = taskStartRequest(task.id)
  return {
    kind: "next-task",
    taskId: task.id,
    kindLabel: task.followUp ? "後続のタスク" : "次のタスク",
    label: request,
    note: task.summary,
    draft: `${request}\n${task.summary}`,
  }
}

/**
 * 「続ける」の一手。
 * 残りの作業があればそれを札の字にする（吹き出しが残りを声に出している間は、同じ残りを重ねない）。
 * 下書きは残りの文を写さず、書き手が渡した続きの依頼の文があればそれ、無ければ「続きを進めて。」にする。
 * 残りの作業が無く `Options` に採った案があれば、その案で進める依頼にする。
 */
function continueStepOf(
  remaining: SessionRemaining,
  remainingVoiced: boolean,
  options: readonly { readonly name: string; readonly verdict: string }[],
): DraftStep | undefined {
  if (remaining.kind === "remaining" && remaining.text.trim() !== "") {
    const request = remaining.request?.trim() ?? ""
    return draftStep(
      "continue",
      "続ける",
      request === "" ? "続きを進めて。" : request,
      request === "" && !remainingVoiced ? remaining.text.trim() : "",
    )
  }
  const adopted = options.find((item) => item.verdict === "adopt")?.name.trim() ?? ""
  return adopted === ""
    ? undefined
    : draftStep("continue", "続ける", `${quoted(adopted)}で進めて。`, "")
}

/**
 * 止めたところから続ける残りの作業を持つ「再開する」。残りの作業が無ければ undefined。
 * `remaining` は札に添える残りの文で、吹き出しが声に出していれば空。
 */
function resumedWorkOf(
  remaining: SessionRemaining,
  remainingVoiced: boolean,
): { readonly step: DraftStep; readonly remaining: string } | undefined {
  if (remaining.kind !== "remaining" || remaining.text.trim() === "") {
    return undefined
  }
  const request = remaining.request?.trim() ?? ""
  const shown = remainingVoiced ? "" : remaining.text.trim()
  return {
    step: draftStep("resume", "再開する", request === "" ? RESUME_REQUEST : request, shown),
    remaining: shown,
  }
}

function draftStep(
  kind: "resume" | "continue",
  kindLabel: string,
  draft: string,
  extra: string,
): DraftStep {
  return { kind, kindLabel, ...labelAndNoteOf(draft, extra), draft }
}

/** 主の字は下書きの1行目、2行目以降は添え書きの頭に回す。`extra` は続ける対象など、下書きの外から足す添え書き。 */
function labelAndNoteOf(
  draft: string,
  extra: string,
): { readonly label: string; readonly note: string } {
  const [head = "", ...rest] = draft.split("\n")
  return { label: head, note: [...rest, extra].filter(Boolean).join("\n") }
}

/** 名前を依頼の文の中に置くときの括り。名前の中の空白や読点で、文の切れ目が分からなくならないようにする。 */
function quoted(name: string): string {
  return `「${name}」`
}
