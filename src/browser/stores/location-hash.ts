// `location.hash` の書き方を決める唯一の場所。
// 1本の hash を2つの store（出している画面・見ているターン）が読むので、片方が書くときにもう片方の部分を消さないよう、読み書きはここの `HashRoute` を通す。
//
// 形は `#<画面>?pack=<名前>&date=<日付>&open=<1件の ID>&task=<タスクの ID>&turn=<番号>`。
// 画面は `?` の前、ターンは `turn` の値、キャラクター画面で選んでいるパックは `pack` の値、成果の画面で見ている日は `date` の値、
// 見直しの画面で開いている1件は `open` と `task` の値:
//
// - `#`                           会話の画面・今回に追従（リンクの `href` に空文字を書けないので `#`）
// - `#?turn=3`                    会話の画面・通し番号 3 のターンに留める
// - `#character?turn=3`           キャラクター画面（使用中のパック）。ターンは会話の画面へ戻ったときのために運ぶ
// - `#character?pack=tsukumo`     キャラクター画面で `tsukumo` のパックを選んでいる
// - `#achievement?date=YYYY-MM-DD` 成果の画面でその日を見ている
// - `#report?open=<1件の ID>&task=<タスクの ID>` 見直しの画面でその1件を開き、そのタスクの箇所を指している
// - `#design`                     見本帳（帯に出さない）
//
// パックと見ている日を `?` の前に置かないのは、`turn` と同じく画面の上に乗る付随情報だから。
// `pack` はキャラクター画面、`date` は成果の画面、`open` と `task` は見直しの画面のときだけ読み、ほかの画面へ移ると落ちる（戻ると使用中のパック・今日・指定なしから）。
// 新しく作るダイアログは URL を持たない（表示上の状態なので保存しない）。
//
// 今回に追従しているときは `turn` を書かない。
// 留めたターンだけが URL に乗るので、何も選んでいない人のリロードは今回を出す。
// `date` も今日を見ているときは書かない。
// 今日かどうかはサーバの応答でしか分からない（ブラウザは時計を読まない）ので、hash 側は「今日」を単なる「無い」として持つ。

import { useSyncExternalStore } from "react"

import {
  type CharacterPackName,
  parseCharacterPackName,
} from "../../shared/character-pack/character-pack-name.ts"
import { dateKeyOf, parseDateKey, type DateKey } from "../../shared/diary/date-key.ts"
import { parseReportArchiveId, type ReportArchiveId } from "../../shared/session/report-archive.ts"

/**
 * 画面の名前とラベルの一覧（唯一の正典）。
 * `Screen` 型・帯のメニューの並び（`SCREEN_NAV_ITEMS`）・hash の `?` より前のパス（{@link pathOf}）は全部ここから導く。
 * 画面を足したら、画面の部品を引く表（`LAYOUT_SCREENS` の `overlay`）にも登録する（忘れると型エラーになる）。
 */
const SCREEN_LIST = [
  { screen: "conversation", label: "会話" },
  { screen: "character", label: "キャラ" },
  { screen: "token-usage", label: "トークン" },
  { screen: "achievement", label: "成果" },
  { screen: "report", label: "レポート" },
] as const satisfies readonly { readonly screen: string; readonly label: string }[]

/** 帯のメニューに出る画面。 */
export type NavScreen = (typeof SCREEN_LIST)[number]["screen"]

/** 帯に出さず、hash を打って開く画面（見本帳）。 */
const HIDDEN_SCREEN_LIST = [{ screen: "design" }] as const satisfies readonly {
  readonly screen: string
}[]

/** 出している画面。hash が対応しない値のときは会話の画面に落ちる。 */
export type Screen = NavScreen | (typeof HIDDEN_SCREEN_LIST)[number]["screen"]

/** 帯のメニューが並べる順そのもの。 */
export const SCREEN_NAV_ITEMS: readonly { readonly screen: NavScreen; readonly label: string }[] =
  SCREEN_LIST

/**
 * 見ているターン。`"newest"` は今回に追従する（新しいターンが始まればそちらへ移る）。
 * 番号はそのターン（`mainViewTurns` が振る通し番号）に留める。
 *
 * プリミティブの合併にしてあるのは、`useSyncExternalStore` のスナップショットにそのまま使えるようにするため（オブジェクトだと読むたびに別物になり、描き直しが止まらない）。
 */
export type ViewedTurn = "newest" | number

/**
 * キャラクター画面で選んでいるパック。`in-use` は使用中のパックを出す（`pack` が無いとき）。
 * 名前が一覧に無いときにどうするかは読む側が決める。
 */
export type PackSelection =
  | { readonly kind: "in-use" }
  | { readonly kind: "named"; readonly name: CharacterPackName }

/**
 * 成果の画面で見ている日。`"today"` は今日を見る（`date` が無いとき）。
 * 「今日」の具体的な日付はサーバの応答でしか分からない（ブラウザは時計を読まない）ので、ここでは「指定していない」ことだけを表す。
 */
export type AchievementDateSelection =
  | { readonly kind: "today" }
  | { readonly kind: "chosen"; readonly date: DateKey }

/**
 * 見直しの画面で開いている1件。`unspecified` は指定なし（`open` が無いとき）。
 * `taskId` は、複数のタスクを覆う1件のうち指しているタスク。
 */
export type ReportArchiveSelection =
  | { readonly kind: "unspecified" }
  | { readonly kind: "chosen"; readonly id: ReportArchiveId; readonly taskId?: string }

export type HashRoute = {
  readonly screen: Screen
  readonly turn: ViewedTurn
  readonly pack: PackSelection
  readonly achievementDate: AchievementDateSelection
  readonly reportArchive: ReportArchiveSelection
}

/** hash の値の型。スナップショットが同じ値なら描き直さないよう、プリミティブに限る。 */
type HashSnapshot = string | number

const TURN_PARAM = "turn"
const PACK_PARAM = "pack"
const DATE_PARAM = "date"
const OPEN_PARAM = "open"
const TASK_PARAM = "task"
export const IN_USE: PackSelection = { kind: "in-use" }
export const TODAY: AchievementDateSelection = { kind: "today" }
export const UNSPECIFIED: ReportArchiveSelection = { kind: "unspecified" }
const TURN_ID_PATTERN = /^-?\d+$/

/**
 * hash を読んで、そこから選んだ1つの値を返す。
 * `select` はプリミティブを返す（画面だけ読む側は、ターンだけが変わった hash で描き直さずに済む）。
 */
export function useHashRoute<T extends HashSnapshot>(select: (route: HashRoute) => T): T {
  const read = (): T => select(parseHash(window.location.hash))
  // サーバ側で描くことは無いので、サーバ用のスナップショットも同じ読み取りでよい。
  return useSyncExternalStore(subscribeToHash, read, read)
}

/** いまの hash を読む（書き換える直前に、自分が持たない部分を残すため）。 */
export function readHashRoute(): HashRoute {
  return parseHash(window.location.hash)
}

/** hash を書く。`hashchange` が起きて {@link useHashRoute} が読み直す。履歴に1つ登録される。 */
export function writeHashRoute(route: HashRoute): void {
  window.location.hash = formatHash(route)
}

/** `<a href>` にそのまま書ける hash（会話の画面・今回に追従なら `#`）。 */
export function formatHash(route: HashRoute): string {
  const params = new URLSearchParams()
  if (route.screen === "character" && route.pack.kind === "named") {
    params.set(PACK_PARAM, route.pack.name)
  }
  if (route.screen === "achievement" && route.achievementDate.kind === "chosen") {
    params.set(DATE_PARAM, route.achievementDate.date)
  }
  if (route.screen === "report" && route.reportArchive.kind === "chosen") {
    params.set(OPEN_PARAM, route.reportArchive.id)
    if (route.reportArchive.taskId !== undefined) {
      params.set(TASK_PARAM, route.reportArchive.taskId)
    }
  }
  if (route.turn !== "newest") {
    params.set(TURN_PARAM, String(route.turn))
  }
  const query = params.toString()
  return `#${pathOf(route.screen)}${query === "" ? "" : `?${query}`}`
}

/** 画面と hash の `?` より前の対応。会話の画面だけ空（`#` だけになる）で、ほかは画面名そのまま。 */
function pathOf(screen: Screen): string {
  return screen === "conversation" ? "" : screen
}

function parseHash(hash: string): HashRoute {
  const body = hash.startsWith("#") ? hash.slice(1) : hash
  const queryStart = body.indexOf("?")
  const path = queryStart === -1 ? body : body.slice(0, queryStart)
  const params = new URLSearchParams(queryStart === -1 ? "" : body.slice(queryStart + 1))
  const screen = screenOf(path)
  return {
    screen,
    turn: turnOf(params.get(TURN_PARAM)),
    pack: screen === "character" ? packOf(params.get(PACK_PARAM)) : IN_USE,
    achievementDate: screen === "achievement" ? achievementDateOf(params.get(DATE_PARAM)) : TODAY,
    reportArchive:
      screen === "report"
        ? reportArchiveOf(params.get(OPEN_PARAM), params.get(TASK_PARAM))
        : UNSPECIFIED,
  }
}

function subscribeToHash(onStoreChange: () => void): () => void {
  window.addEventListener("hashchange", onStoreChange)
  return () => {
    window.removeEventListener("hashchange", onStoreChange)
  }
}

function screenOf(path: string): Screen {
  const entries: readonly { readonly screen: Screen }[] = [...SCREEN_LIST, ...HIDDEN_SCREEN_LIST]
  return entries.find((entry) => pathOf(entry.screen) === path)?.screen ?? "conversation"
}

/** `URLSearchParams.get` の `null`（無い）もここで畳む。番号に読めない値は今回に追従する。 */
function turnOf(value: string | null): ViewedTurn {
  if (value === null || !TURN_ID_PATTERN.test(value)) {
    return "newest"
  }
  return Number(value)
}

/** `pack` が無い・パックの名前として通らない値は「選んでいない」に畳む。 */
function packOf(value: string | null): PackSelection {
  const name = value === null ? undefined : parseCharacterPackName(value)
  return name === undefined ? IN_USE : { kind: "named", name }
}

/**
 * `date` を日付キーに正規化する（`YYYYMMDD` や時刻つきの表記も `YYYY-MM-DD` に直す）。
 * 無い・読めない値は「今日」に畳む。
 */
function achievementDateOf(value: string | null): AchievementDateSelection {
  const date = parseDateKey(dateKeyOf(value ?? "")?.toString() ?? "")
  return date === undefined ? TODAY : { kind: "chosen", date }
}

/** `open` が1件の ID として通らなければ指定なし。`task` は `open` があるときだけ読む。 */
function reportArchiveOf(open: string | null, task: string | null): ReportArchiveSelection {
  const id = open === null ? undefined : parseReportArchiveId(open)
  if (id === undefined) {
    return UNSPECIFIED
  }
  return task === null || task === ""
    ? { kind: "chosen", id }
    : { kind: "chosen", id, taskId: task }
}
