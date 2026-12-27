// メインビューに出すターン（`mainViewTurns` の導出）を、姿1つにつき1回だけ畳む場所。
//
// 畳みは5パスで、記録は最大20ターン分ある。
// 同じ導出を選んでいるターンの追従とメインビューの中身の2箇所が読むので、ここで1回だけ計算する。
//
// `useSession` のセレクタは同じ姿なら同じものを返す必要があるので、姿そのものをキーにして結果を覚える（`WeakMap` なので、古い姿と一緒に落ちる）。

import { replaceEqualDeep } from "@tanstack/react-query"

import { isExchangeClosed } from "../../shared/session/conversation-moment.ts"
import type { FinishedConversation, SessionRecord } from "../../shared/session/session-record.ts"
import type { SessionState } from "../../shared/session/session-state.ts"
import { bodiesOf, reportDraftingOf, type TurnBodies } from "../../shared/session/turn-progress.ts"
import { splitIntoTurns, turnIdOf, type Turn } from "../../shared/session/turn.ts"
import {
  conversationStreamRows,
  type ConversationStreamRow,
} from "../domain/main-view/conversation-stream.ts"
import { mainViewEntries } from "../domain/main-view/main-view-entry.ts"
import type { MainViewEntry, MainViewTurn } from "../domain/main-view/main-view-shape.ts"
import {
  MAX_MAIN_VIEW_TURNS,
  mainViewTurns,
  withReportDrafting,
} from "../domain/main-view/main-view.ts"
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
  const renewal = renewalOf(state)
  const segments = splitIntoTurns(mainViewEntries(state)).slice(-MAX_MAIN_VIEW_TURNS)
  const derived = withReportDrafting(
    segments.flatMap((segment, index) => {
      const entries = entriesOfSegment(segment)
      return index === segments.length - 1
        ? mainViewTurns(entries, unsettledBodies(state), isExchangeClosed(state))
        : closedTurnOf(entries)
    }),
    reportDraftingOf(state.sdkTurn),
  )
    .map((turn) => withRenewed(turn, renewal))
    .map((turn) => replaceEqualDeep(previous.get(turn.id), turn))
  const turns =
    derived.length === latestTurns.length &&
    derived.every((turn, index) => turn === latestTurns[index])
      ? latestTurns
      : derived
  TURNS_BY_STATE.set(state, turns)
  latestTurns = turns
  return turns
}

/** 会話の更新の一覧を載せるやり取りの番号と、載せる一覧。 */
type Renewal = { readonly turnId: number; readonly past: readonly FinishedConversation[] }

/**
 * 選んだやり取りの、会話の流れの行（選んだ1件だけを姿1つにつき1回だけ区切る）。
 * ツールの記録が届くだけの更新では中身が変わらず、参照も保たれるので、出ているやり取りは描き直されない。
 */
export function useConversationStreamRows(turnId: number): readonly ConversationStreamRow[] {
  return useSession((session) => streamRowsOf(session.state, turnId))
}

type SegmentTurns = readonly MainViewTurn[]

/** 次のやり取りが始まって閉じたやり取りの畳み。数えるのは、そのやり取りの記録を畳んだ表示の記録（`MainViewEntry`）が全部前と同じかどうか。 */
const CLOSED_TURN_BY_FIRST_ENTRY = new WeakMap<
  MainViewEntry,
  { readonly entries: readonly MainViewEntry[]; readonly turns: SegmentTurns }
>()

/** 閉じたやり取りの本文は、もう伸びない・最終レポートの札を立ててよいものとして畳む。 */
const CLOSED_BODIES: TurnBodies = { report: false, utterance: false }

const STREAM_ROWS_BY_STATE = new WeakMap<
  SessionState,
  Map<number, readonly ConversationStreamRow[]>
>()

/** やり取りの記録（先頭の記録を鍵にする）と、そこから区切った行。記録が全部前と同じなら区切り直さない。 */
const STREAM_ROWS_BY_FIRST_RECORD = new WeakMap<
  SessionRecord,
  { readonly records: readonly SessionRecord[]; readonly rows: readonly ConversationStreamRow[] }
>()

/** 姿1つから区切った、やり取りの流れの行の数（読む口は {@link useConversationStreamRows} と同じ）。やり取りが無ければ 0。 */
export function conversationStreamRowCountOf(state: SessionState, turnId: number): number {
  return streamRowsOf(state, turnId).length
}

function entriesOfSegment(segment: Turn<MainViewEntry>): readonly MainViewEntry[] {
  return segment.kind === "request" ? [segment.request, ...segment.records] : segment.records
}

/**
 * 閉じたやり取り1つぶんの表示の記録から畳んだやり取り。
 * 表示の記録は記録1件ごとに覚えられていて（`mainViewEntries`）、記録も頼る値も変わらなければ同じ参照で返る。
 * そのため、全部の参照が前と同じなら畳み直さず前の結果を返し、1件でも違えば（バックグラウンドの完了の知らせや `report` の要約で差し替わったとき）そのやり取りだけ畳み直す。
 */
function closedTurnOf(entries: readonly MainViewEntry[]): SegmentTurns {
  const first = entries[0]
  if (first === undefined) {
    return []
  }
  const remembered = CLOSED_TURN_BY_FIRST_ENTRY.get(first)
  if (
    remembered !== undefined &&
    remembered.entries.length === entries.length &&
    remembered.entries.every((entry, index) => entry === entries[index])
  ) {
    return remembered.turns
  }
  const turns = mainViewTurns(entries, CLOSED_BODIES, true)
  CLOSED_TURN_BY_FIRST_ENTRY.set(first, { entries, turns })
  return turns
}

const NO_ROWS: readonly ConversationStreamRow[] = []

function streamRowsOf(state: SessionState, turnId: number): readonly ConversationStreamRow[] {
  const byTurn =
    STREAM_ROWS_BY_STATE.get(state) ?? new Map<number, readonly ConversationStreamRow[]>()
  STREAM_ROWS_BY_STATE.set(state, byTurn)
  const remembered = byTurn.get(turnId)
  if (remembered !== undefined) {
    return remembered
  }
  const turn = splitIntoTurns(state.records).find((candidate) => turnIdOf(candidate) === turnId)
  const rows = turn === undefined ? NO_ROWS : rowsOfTurn(turn)
  byTurn.set(turnId, rows)
  return rows
}

function rowsOfTurn(turn: Turn<SessionRecord>): readonly ConversationStreamRow[] {
  const records = turn.kind === "request" ? [turn.request, ...turn.records] : turn.records
  const first = records[0]
  if (first === undefined) {
    return NO_ROWS
  }
  const remembered = STREAM_ROWS_BY_FIRST_RECORD.get(first)
  if (
    remembered !== undefined &&
    remembered.records.length === records.length &&
    remembered.records.every((record, index) => record === records[index])
  ) {
    return remembered.rows
  }
  const rows = replaceEqualDeep(remembered?.rows ?? NO_ROWS, conversationStreamRows(turn))
  STREAM_ROWS_BY_FIRST_RECORD.set(first, { records, rows })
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
 * バックグラウンドの仕事（サブエージェント・バックグラウンドのコマンド）を待って黙ると SDK が `result` を出すので `turn-finished` が届き、`finished` に落ちる。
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

/**
 * 会話の更新（`conversation-renewed`。更新した会話の記録の先頭にあり、あっても1件）の直後の依頼と、その一覧。
 * 依頼がまだ届いていなければ、載せる先のやり取りがないので無い。
 */
function renewalOf(state: SessionState): Renewal | undefined {
  const renewedIndex = state.records.findLastIndex(
    (record) => record.kind === "conversation-renewed",
  )
  const renewed = state.records[renewedIndex]
  if (renewed?.kind !== "conversation-renewed") {
    return undefined
  }
  const request = state.records.slice(renewedIndex + 1).find((record) => record.kind === "request")
  return request?.kind === "request" ? { turnId: request.turnId, past: renewed.past } : undefined
}

function withRenewed(turn: MainViewTurn, renewal?: Renewal): MainViewTurn {
  return renewal !== undefined && renewal.turnId === turn.id
    ? { ...turn, renewed: renewal.past }
    : turn
}
