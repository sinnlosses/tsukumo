// メインビューに出すターン（`mainViewTurns` の導出）を、姿1つにつき1回だけ畳む場所。
//
// 畳みは5パスで、記録は最大20ターン分ある。
// 同じ導出を選んでいるターンの追従とメインビューの中身の2箇所が読むので、ここで1回だけ計算する。
//
// `useSession` のセレクタは同じ姿なら同じものを返す必要があるので、姿そのものをキーにして結果を覚える（`WeakMap` なので、古い姿と一緒に落ちる）。

import { replaceEqualDeep } from "@tanstack/react-query"

import { isExchangeClosed } from "../../shared/session/conversation-moment.ts"
import { mainViewEntries } from "../../shared/session/main-view-entry.ts"
import type { MainViewTurn } from "../../shared/session/main-view-shape.ts"
import type { SessionState } from "../../shared/session/session-state.ts"
import { bodiesOf, reportDraftingOf, type TurnBodies } from "../../shared/session/turn-progress.ts"
import { splitIntoTurns, turnIdOf } from "../../shared/session/turn.ts"
import {
  conversationStreamRows,
  type ConversationStreamRow,
} from "../domain/main-view/conversation-stream.ts"
import { mainViewTurns, withReportDrafting } from "../domain/main-view/main-view.ts"
import { useSession } from "./session.ts"

const TURNS_BY_STATE = new WeakMap<SessionState, readonly MainViewTurn[]>()

/** 直前に畳んだ結果。次の姿の畳みで、中身の等しいターンの参照を保つために持つ。 */
let latestTurns: readonly MainViewTurn[] = []

/** メインビューに出すターン（昇順。末尾が今回）。 */
export function useMainViewTurns(): readonly MainViewTurn[] {
  return useSession((session) => mainViewTurnsOf(session.state))
}

/**
 * 姿1つから畳んだターン。2回目からは覚えたものを返すので、セレクタの中から呼んでよい。
 * 直前に畳んだ結果と中身の等しいターン・ステップは、直前の結果のものをそのまま返す。
 * 直前の結果はやり取りの番号で引く。
 * 添字で揃えると、集計期間から古いやり取りが落ちたときに中身の等しい別のやり取りの参照が残り、ステップの出どころの記録が流れの行の記録と食い違う。
 */
export function mainViewTurnsOf(state: SessionState): readonly MainViewTurn[] {
  const remembered = TURNS_BY_STATE.get(state)
  if (remembered !== undefined) {
    return remembered
  }
  const previous = new Map(latestTurns.map((turn) => [turn.id, turn]))
  const derived = withReportDrafting(
    mainViewTurns(mainViewEntries(state), unsettledBodies(state), isExchangeClosed(state)),
    reportDraftingOf(state.sdkTurn),
  ).map((turn) => replaceEqualDeep(previous.get(turn.id), turn))
  const turns =
    derived.length === latestTurns.length &&
    derived.every((turn, index) => turn === latestTurns[index])
      ? latestTurns
      : derived
  TURNS_BY_STATE.set(state, turns)
  latestTurns = turns
  return turns
}

const STREAM_ROWS_BY_STATE = new WeakMap<
  SessionState,
  ReadonlyMap<number, readonly ConversationStreamRow[]>
>()

/** 直前に区切った結果。中身の等しいやり取りの行の参照を保つために持つ。 */
let latestStreamRows: ReadonlyMap<number, readonly ConversationStreamRow[]> = new Map()

/**
 * 選んだやり取りの、会話の流れの行（記録の区切りは姿1つにつき1回だけ行う）。
 * ツールの記録が届くだけの更新では中身が変わらず、参照も保たれるので、出ているやり取りは描き直されない。
 */
export function useConversationStreamRows(turnId: number): readonly ConversationStreamRow[] {
  return useSession((session) => streamRowsOf(session.state).get(turnId) ?? NO_ROWS)
}

/** 姿1つから区切った、やり取りの流れの行の数（読む口は {@link useConversationStreamRows} と同じ）。やり取りが無ければ 0。 */
export function conversationStreamRowCountOf(state: SessionState, turnId: number): number {
  return (streamRowsOf(state).get(turnId) ?? NO_ROWS).length
}

const NO_ROWS: readonly ConversationStreamRow[] = []

function streamRowsOf(state: SessionState): ReadonlyMap<number, readonly ConversationStreamRow[]> {
  const remembered = STREAM_ROWS_BY_STATE.get(state)
  if (remembered !== undefined) {
    return remembered
  }
  const rows = new Map(
    splitIntoTurns(state.records).map((turn) => {
      const id = turnIdOf(turn)
      return [
        id,
        replaceEqualDeep(latestStreamRows.get(id) ?? NO_ROWS, conversationStreamRows(turn)),
      ]
    }),
  )
  STREAM_ROWS_BY_STATE.set(state, rows)
  latestStreamRows = rows
  return rows
}

/**
 * いちばん新しいやり取りでまだ伸びうる本文の種類（`mainViewTurns` の2つめの引数）。
 *
 * 伸びうるのは、いま走っている SDK のターンで届いた本文だけ（`SessionState.sdkTurn` の `bodies`）。
 * サブエージェントの `SendMessage` やバックグラウンドタスクの通知で claude が自分で続きのターンを始めると `running` に戻る。
 * そこで前の SDK ターンで確定した `report` まで伏せると、通知が届くたびに出ていた中間レポートが消えて、ターンが終わると同じものが出直す（画面で出た）。
 *
 * ターンが `running` かどうかだけでは足りない。
 * 背景の仕事（サブエージェント・背景のコマンド）を待って黙ると SDK が `result` を出すので `turn-finished` が届き、`finished` に落ちる。
 * 通知で再開したぶんは新しい依頼ではないので二度と立たず、そこから伸びる本文が「確定済み」として1文字目から出てしまう。
 * 書き上げる演出はマウントした時点の DOM しか相手にしないので、演出は数十文字ぶんで終わり、残りは隠されないまま流れ込み、ミニ立ち絵が本文の途中に立ったまま残る（画面で出た）。
 *
 * 書きかけがあるあいだ（`partialUtterance` が空でない）は伸びる途中とみなす。
 *
 * `report` の外の本文だけは、前の SDK ターンのものも伏せる。
 * ターンが動いているあいだと、バックグラウンドタスクが残っているあいだ（続きのターンが来うる）は出さない。
 * `report` の無いやり取りで出るのは `report` を呼ぶまでのつなぎの一言が多く、`report` が来た時点でどのみち消える（`selectToolReports`）ので、出したものが消える往復も起きない。
 */
function unsettledBodies(state: SessionState): TurnBodies {
  const running = state.turn.kind === "running"
  return {
    report: running && bodiesOf(state.sdkTurn).report,
    utterance: running || state.backgroundTasks.length > 0 || state.partialUtterance !== "",
  }
}
