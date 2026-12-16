// 進み具合のプログレスバーの縦線の右に出す、いまの手順の一文のロジック。文は `nowStepStatementOf` が言う。
// 手順が替わったときは、前の文を「抜ける文」として覚え、器が上へ抜けるあいだだけ重ねて出す。

import { useState } from "react"

import { reportDraftingOf } from "../../../../../../../shared/session/turn-progress.ts"
import { useNowWhile } from "../../../../../../stores/clock.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { shownActivitySourceOf, shownPhaseNamesOf } from "../../../domain/shown-lane.ts"
import { nowStepKeyOf, nowStepStatementOf, type Doing } from "../domain/now-step-statement.ts"
import { useWorkStripSource } from "./use-work-strip-source.ts"

export type WorkStripNow =
  | { readonly kind: "none" }
  | {
      readonly kind: "shown"
      readonly statement: Doing
      /** 手順が替わると変わる。器は鍵で入る文を作り直し、入る動きを掛ける。 */
      readonly key: string
      /** 上へ抜けている途中の前の文。 */
      readonly leaving: NowLeaving
      /** 抜ける動きが終わったとき、抜ける文を消す。 */
      readonly onLeft: () => void
    }

export type NowLeaving =
  | { readonly kind: "none" }
  | { readonly kind: "statement"; readonly statement: Doing }

type Seen =
  | { readonly kind: "none" }
  | { readonly kind: "doing"; readonly key: string; readonly statement: Doing }

const NONE = { kind: "none" } as const

export function useWorkStripNow(): WorkStripNow {
  const source = useWorkStripSource()
  const reportDrafting = useSession((session) => reportDraftingOf(session.state.sdkTurn))
  const workflowSteps = useSession((session) => session.state.workflowSteps)
  const workflowProgress = useSession((session) => session.state.workflowProgress)
  const apiTrouble = useSession((session) => session.state.apiTrouble)
  const records = useSession((session) => session.state.records)
  const cwd = useSession((session) => session.state.cwd)
  const now = useNowWhile(source.counting)
  const [seen, setSeen] = useState<Seen>(NONE)
  const [leaving, setLeaving] = useState<NowLeaving>(NONE)

  const statement =
    source.kind === "shown" && source.nowStatement
      ? nowStepStatementOf(
          shownActivitySourceOf(source.lane, {
            turnStepList: source.turnStepList,
            firstPending: source.pending[0],
            reportDrafting,
            backgroundTasks: source.backgroundTasks,
            workflowSteps,
            workflowProgress,
            turn: source.turn,
            apiTrouble,
            records,
            phaseNames: shownPhaseNamesOf(source.lane, source.turnStepList.plan),
            now,
            ...(cwd === undefined ? {} : { cwd }),
          }),
        )
      : NONE
  const current: Seen =
    statement.kind === "doing" ? { kind: "doing", key: nowStepKeyOf(statement), statement } : NONE

  if (current.kind === "none") {
    if (seen.kind !== "none") {
      setSeen(NONE)
      setLeaving(NONE)
    }
    return NONE
  }
  const replaced = seen.kind === "doing" && seen.key !== current.key
  if (seen.kind !== "doing" || replaced || seen.statement.elapsed !== current.statement.elapsed) {
    setSeen(current)
    if (replaced) {
      setLeaving({ kind: "statement", statement: seen.statement })
    }
  }
  return {
    kind: "shown",
    statement: current.statement,
    key: current.key,
    leaving: replaced ? { kind: "statement", statement: seen.statement } : leaving,
    onLeft: () => setLeaving(NONE),
  }
}
