// Beads の閉じた課題を読み、成果（1日ぶんと灯りの暦）を数える境界。数える判断は core の純関数が持つ。
//
// 終えたタスクは Beads の閉じた課題（`closed_at`）だけから数える。
// `.beads` が無い（`bd where` が見つけない・`bd` が無い）ときは `{ kind: "unknown" }`（200 のまま配ってよい）。
// `.beads` があるのに `bd` が落ちた・時間切れのときは `{ kind: "unavailable" }` で、呼び出し側が 503 にする（部分的な数を出さない）。

import { countBy } from "remeda"

import {
  achievementCalendarDateKeys,
  type AchievementCalendar,
} from "../../../shared/achievement/achievement-calendar.ts"
import type {
  DailyAchievement,
  DiaryDayRead,
  DiaryMaterialTask,
} from "../../../shared/achievement/achievement.ts"
import type { DateKey } from "../../../shared/diary/date-key.ts"
import type { DoneTask } from "../../../shared/repository/task-summary.ts"
import {
  localDateEpochRange,
  localDateKey,
  localPlainDateTimeAt,
} from "../../adapter/local-time.ts"
import type { BeadsOutcome } from "../../repository/adapter/beads/beads-port.ts"
import {
  beadsIdOfTaskId,
  doneTasksOfBeadsIssues,
  taskIdOfBeadsId,
} from "../../repository/adapter/beads/beads-task.ts"
import {
  isWithinRereadInterval,
  readBeadsIssues,
  type BeadsStamp,
} from "../../repository/adapter/beads/beads.ts"
import { reuseOrReread } from "../core/beads-reread.ts"
import { beforeState } from "../core/before-state.ts"
import { dailyAchievementOf, dayDoneTasksOf } from "../core/daily-achievement.ts"

/** Beads を読んで終えたタスクに畳んだ結果。`missing` は `.beads` が無い、`unavailable` は `.beads` があるのに読めなかった。 */
type AchievementBeadsRead = readonly DoneTask[] | "missing" | "unavailable"

/**
 * 成果の読みが覚えるものの入れ物。配線が1つ作り、{@link readAchievement} と {@link readAchievementCalendar} の両方に渡す。
 * 課題の変化の印が前に読んだときと同じなら `bd list` を起こさず同じ結果を返す。
 * 印が同じでも、前回読み始めてから `BEADS_REREAD_INTERVAL_MS` 経っていれば読み直す。
 */
export type AchievementCache = {
  readonly readBeads: () => Promise<AchievementBeadsRead>
}

/**
 * `cwd` の {@link AchievementCache} を1つ作る。
 * 印が変わっても、前に読めた結果があればそれを先に返し、課題の読みは裏で読み直す。
 * 裏の読みが終われば次の読みから新しい結果が出る。最初の1回だけは読み終わるまで待つ。
 */
export function createAchievementCache(
  cwd: string,
  now: () => number,
  readBeadsStamp: () => Promise<BeadsStamp>,
): AchievementCache {
  let lastBeadsRead:
    | {
        readonly stamp: string
        readonly at: number
        readonly read: Promise<AchievementBeadsRead>
      }
    | undefined = undefined
  let lastDone: readonly DoneTask[] | undefined = undefined

  async function readAndRemember(stamp?: string): Promise<AchievementBeadsRead> {
    const result = await readDoneTasks(cwd, stamp)
    if (typeof result !== "string") {
      lastDone = result
    }
    return result
  }

  return {
    readBeads: async () => {
      // 印は `bd list` の前に読む（読んでいるあいだの更新を次の読みで拾うため）。
      const beadsStamp = await readBeadsStamp()
      if (beadsStamp.kind === "missing") {
        return "missing"
      }
      const stamp = beadsStamp.stamp
      const at = now()
      const decision = reuseOrReread(lastBeadsRead, stamp, at, isWithinRereadInterval)
      if (decision.kind === "reuse") {
        return lastDone ?? decision.last.read
      }
      const read = readAndRemember(decision.readStamp)
      // 読み始めた時点で覚え、同時に来た読みにも同じ `bd list` を渡す。
      const remembered = stamp === undefined ? undefined : { stamp, at, read }
      lastBeadsRead = remembered
      const forget = (): void => {
        if (lastBeadsRead === remembered) {
          lastBeadsRead = undefined
        }
      }
      read.then((result) => {
        if (typeof result === "string") {
          forget()
        }
      }, forget)
      return stamp === undefined ? read : (lastDone ?? read)
    },
  }
}

type AchievementRead = { readonly kind: "ok"; readonly achievement: DailyAchievement }
type AchievementCalendarRead = { readonly kind: "ok"; readonly calendar: AchievementCalendar }
type BeadsUnavailable = { readonly kind: "unavailable" }

/** {@link readAchievement} の結果。`unavailable` は呼び出し側が 503 にする。 */
export type ReadAchievementResult = AchievementRead | BeadsUnavailable

/** {@link readAchievementCalendar} の結果。`unavailable` は呼び出し側が 503 にする。 */
export type ReadAchievementCalendarResult = AchievementCalendarRead | BeadsUnavailable

/**
 * 成果を1日ぶん読む。`dateKey` は見る日、`today` はサーバのローカル時刻の今日で、どちらも検証済みの `YYYY-MM-DD`。
 */
export function readAchievement(
  dateKey: DateKey,
  today: DateKey,
  cache: AchievementCache,
): Promise<ReadAchievementResult> {
  return readBeadsWith<AchievementRead>(
    cache,
    { kind: "ok", achievement: { kind: "unknown" } },
    (done) => ({
      kind: "ok",
      achievement: dailyAchievementOf({
        date: dateKey,
        today,
        range: localDateEpochRange(dateKey),
        done,
        registeredOn: registeredOnOf(done),
      }),
    }),
  )
}

/** {@link readDiaryDayMaterial} の結果。`unknown` は `.beads` が無い。 */
export type ReadDiaryDayMaterialResult =
  | { readonly kind: "ok"; readonly day: DiaryDayRead }
  | { readonly kind: "unknown" }
  | BeadsUnavailable

/** 課題の ID を指して本文つきで読む口（Beads の ID の並びを受ける）。 */
export type ReadIssueBodies = (beadsIds: readonly string[]) => Promise<BeadsOutcome>

/**
 * 成果を1日ぶん読み、日記の依頼文の材料（終えたタスクを閉じた時刻の順に並べたもの）を添えて返す。
 * 成果の読みは {@link readAchievement} と同じで、本文つきの読み（`readIssueBodies`）をその日の課題の全部に1回だけ起こして着手前の状況を添える。
 * 本文つきの読みが落ちた・投げた・出力が読めないときは、着手前の状況なしで返す。
 */
export async function readDiaryDayMaterial(
  dateKey: DateKey,
  today: DateKey,
  cache: AchievementCache,
  readIssueBodies: ReadIssueBodies,
): Promise<ReadDiaryDayMaterialResult> {
  const beads = await cache.readBeads()
  if (beads === "unavailable") {
    return { kind: "unavailable" }
  }
  if (beads === "missing") {
    return { kind: "unknown" }
  }
  const range = localDateEpochRange(dateKey)
  const achievement = dailyAchievementOf({
    date: dateKey,
    today,
    range,
    done: beads,
    registeredOn: registeredOnOf(beads),
  })
  const dayDone = dayDoneTasksOf({ range, done: beads })
  const beforeStates = await beforeStatesOf(dayDone, readIssueBodies)
  const materialTasks = dayDone.map((task): DiaryMaterialTask => ({
    id: task.id,
    summary: task.summary,
    closedAtEpochMilliseconds: task.closedAtEpochMilliseconds,
    dropped: task.dropped,
    fromDraft: task.fromDraft,
    closedAtLabel: localPlainDateTimeAt(task.closedAtEpochMilliseconds)
      .toPlainTime()
      .toString({ smallestUnit: "minute" }),
    beforeState: beforeStates.get(task.id),
  }))
  return { kind: "ok", day: { achievement, materialTasks } }
}

/**
 * 灯りの暦（直近5週ぶん）を、日ごとに閉じた課題の数で読む。`today` はサーバのローカル時刻の今日。
 * `diaryDates` は日記が持つ一覧なので、ここでは常に空を返し、実際の値は配線層が差し替える。
 */
export function readAchievementCalendar(
  today: DateKey,
  cache: AchievementCache,
): Promise<ReadAchievementCalendarResult> {
  return readBeadsWith<AchievementCalendarRead>(
    cache,
    { kind: "ok", calendar: { kind: "unknown" } },
    (done) => {
      const countsByDate = countBy(
        done.map((task) => task.closedAtEpochMilliseconds),
        localDateKey,
      )
      return {
        kind: "ok",
        calendar: {
          kind: "known",
          today,
          days: achievementCalendarDateKeys(today).map((date) => ({
            date,
            count: countsByDate[date] ?? 0,
          })),
          diaryDates: [],
        },
      }
    },
  )
}

/** `.beads` が見つかったあとに全件の読み（一覧と共有）から閉じた課題を取り出す。落ちても時間切れでも `unavailable`。 */
async function readDoneTasks(cwd: string, stamp?: string): Promise<AchievementBeadsRead> {
  const beads = await readBeadsIssues(cwd, stamp)
  return beads.kind === "issues" ? doneTasksOfBeadsIssues(beads.issues) : "unavailable"
}

/** Beads を読み、終えたタスクを `toResult` で結果に組む。 */
async function readBeadsWith<Result>(
  cache: AchievementCache,
  missing: Result,
  toResult: (done: readonly DoneTask[]) => Result,
): Promise<Result | BeadsUnavailable> {
  const beads = await cache.readBeads()
  if (beads === "unavailable") {
    return { kind: "unavailable" }
  }
  return beads === "missing" ? missing : toResult(beads)
}

/** タスクID → 着手前の状況。本文が取れない課題は入れない。読めなかったときは空。 */
async function beforeStatesOf(
  tasks: readonly DoneTask[],
  readIssueBodies: ReadIssueBodies,
): Promise<ReadonlyMap<string, string>> {
  try {
    const outcome = await readIssueBodies(tasks.map((task) => beadsIdOfTaskId(task.id)))
    if (outcome.kind !== "issues") {
      return new Map()
    }
    return new Map(
      outcome.issues.flatMap((issue) => {
        const state = beforeState(issue.description)
        return state === "" ? [] : [[taskIdOfBeadsId(issue.id), state] as const]
      }),
    )
  } catch {
    // 本文つきの読みが投げても、着手前の状況なしで振り返りを続ける
    return new Map()
  }
}

/** 終えたタスクごとの作った日（タスクID → ローカルの日付キー）。卒業の登録日に使う。 */
function registeredOnOf(done: readonly DoneTask[]): ReadonlyMap<string, string> {
  return new Map(done.map((task) => [task.id, localDateKey(task.createdAtEpochMilliseconds)]))
}
