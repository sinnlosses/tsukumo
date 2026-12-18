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
  DiaryMaterialTask,
} from "../../../shared/achievement/achievement.ts"
import type { DateKey } from "../../../shared/diary/date-key.ts"
import type { DoneTask } from "../../../shared/repository/task-summary.ts"
import {
  localDateEpochRange,
  localDateKey,
  localPlainDateTimeAt,
} from "../../adapter/local-time.ts"
import type { BeadsOutcome, BeadsStampKey } from "../../repository/adapter/beads/beads-port.ts"
import {
  beadsIdOfTaskId,
  doneTasksOfBeadsIssues,
  taskIdOfBeadsId,
} from "../../repository/adapter/beads/beads-task.ts"
import { readBeadsIssues, type BeadsStamp } from "../../repository/adapter/beads/beads.ts"
import type {
  ReadAchievementCalendarResult,
  ReadAchievementResult,
  ReadDiaryDayMaterialResult,
} from "../core/achievement-read.ts"
import { beforeState } from "../core/before-state.ts"
import { dailyAchievementOf, dayDoneTasksOf } from "../core/daily-achievement.ts"

/** Beads を読んで終えたタスクに畳んだ結果。`missing` は `.beads` が無い、`unavailable` は `.beads` があるのに読めなかった。 */
type AchievementBeadsRead = readonly DoneTask[] | "missing" | "unavailable"

/**
 * 成果の読みが覚えるものの入れ物。配線が1つ作り、{@link readAchievement} と {@link readAchievementCalendar} の両方に渡す。
 * 読み直すかどうかは課題の読み（`readBeadsIssues`）が印と読み直しの間隔で決める。
 */
export type AchievementCache = {
  readonly readBeads: () => Promise<AchievementBeadsRead>
}

/**
 * `cwd` の {@link AchievementCache} を1つ作る。
 * 前に読めた結果があればそれを先に返し、課題の読みは裏で進める。裏の読みが終われば次の読みから新しい結果が出る。
 * 最初の1回と、印が取れないときは読み終わるまで待つ。終えたタスクへの畳みは課題の読みの結果ごとに1回。
 */
export function createAchievementCache(
  cwd: string,
  readBeadsStamp: () => Promise<BeadsStamp>,
): AchievementCache {
  let folded: { readonly beads: BeadsOutcome; readonly done: readonly DoneTask[] } | undefined =
    undefined

  async function readDoneTasks(stamp?: BeadsStampKey): Promise<AchievementBeadsRead> {
    const beads = await readBeadsIssues(cwd, stamp)
    if (beads.kind !== "issues") {
      return "unavailable"
    }
    if (folded?.beads !== beads) {
      folded = { beads, done: doneTasksOfBeadsIssues(beads.issues) }
    }
    return folded.done
  }

  return {
    readBeads: async () => {
      // 印は `bd list` の前に読む（読んでいるあいだの更新を次の読みで拾うため）。
      const beadsStamp = await readBeadsStamp()
      if (beadsStamp.kind === "missing") {
        return "missing"
      }
      const previous = folded?.done
      const read = readDoneTasks(beadsStamp.stamp)
      if (beadsStamp.stamp === undefined || previous === undefined) {
        return read
      }
      // 裏の読みが投げても常駐プロセスを落とさない（次の読みが読み直す）
      void read.catch(() => "unavailable")
      return previous
    },
  }
}

type AchievementRead = { readonly kind: "ok"; readonly achievement: DailyAchievement }
type AchievementCalendarRead = { readonly kind: "ok"; readonly calendar: AchievementCalendar }
type BeadsUnavailable = { readonly kind: "unavailable" }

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
 * `diaryDates` は日記が持つ一覧なので、ここでは常に空を返す（日記のある日を合わせるのは `achievementReads`）。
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
