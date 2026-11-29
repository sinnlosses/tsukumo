// 成果の日記を、本番の依頼文と書き手で1日ぶん試し書きする。
// 依頼の組み立て（buildDiaryWriteRequest）と書き手（createDiaryWriter・queryDiary）は本番のものをそのまま通し、保存の口だけ --out への書き出しに替える。
// 標準出力には数だけを出す（依頼文の字数・所要・受け付けの結果・本文の字数・しおりの位置・表情・名前の字数・できるようになったことの件数・拒まれた回数）。
// 依頼文と日記の全文は --out の request.txt と diary.json にだけ書く。--out がリポジトリの中なら書かずに終わる。
// 利用者の日記の置き場（~/.tsukumo/diary/）には書かない。材料はこの作業ディレクトリの Beads と、指定したキャラクターパックの人格。
//
// 使い方:
//   node scripts/dev/diary-write-trial.ts --date <YYYY-MM-DD> --model sonnet --pack tsukumo --out /tmp/diary-trial

import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import process from "node:process"
import { parseArgs } from "node:util"

import {
  createAchievementCache,
  readDiaryDayMaterial,
} from "../../src/server/achievement/adapter/closed-issue.ts"
import { createServerClock, todayLocalDateKey } from "../../src/server/adapter/local-time.ts"
import { listCharacterPacks } from "../../src/server/character-pack/adapter/character-pack.ts"
import { readDiaryDayWithRecent } from "../../src/server/diary/adapter/diary.ts"
import { queryDiary } from "../../src/server/diary/adapter/sdk-diary.ts"
import { buildDiaryWriteRequest } from "../../src/server/diary/core/diary-request.ts"
import type { DiaryIntake } from "../../src/server/diary/core/diary-tool.ts"
import { createDiaryWriter } from "../../src/server/diary/core/diary-writer.ts"
import {
  createBeadsStampReader,
  readBeadsIssuesById,
} from "../../src/server/repository/adapter/beads/beads.ts"
import { expressionChoices } from "../../src/shared/character-pack/expression-choice.ts"
import { parseDateKey } from "../../src/shared/diary/date-key.ts"
import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import {
  isInsideRepository,
  measureLines,
  measureTrial,
  type TrialParagraph,
} from "./lib/diary-write-trial.ts"

const USAGE =
  "使い方: node scripts/dev/diary-write-trial.ts --date <YYYY-MM-DD> --model <名> --pack <パック名> --out <リポジトリの外のディレクトリ>\n"

async function main(argv: readonly string[]): Promise<number> {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      date: { type: "string" },
      model: { type: "string" },
      pack: { type: "string" },
      out: { type: "string" },
    },
  })
  const date = parseDateKey(values.date ?? "")
  if (
    date === undefined ||
    values.model === undefined ||
    values.pack === undefined ||
    values.out === undefined
  ) {
    process.stderr.write(USAGE)
    return 2
  }
  const out = path.resolve(values.out)
  if (isInsideRepository(out, REPOSITORY_ROOT)) {
    process.stderr.write("--out はリポジトリの外を指す。書かずに終わる\n")
    return 2
  }

  const cwd = process.cwd()
  const pack = listCharacterPacks(cwd).find((listed) => listed.name === values.pack)
  if (pack === undefined) {
    process.stderr.write(`キャラクターパック ${values.pack} が見つからない\n`)
    return 2
  }

  const clock = createServerClock()
  const cache = createAchievementCache(cwd, clock, createBeadsStampReader(cwd))
  const built = await buildDiaryWriteRequest(date, values.model, async (day) => {
    const today = parseDateKey(todayLocalDateKey(clock))
    if (today === undefined) {
      return undefined
    }
    const result = await readDiaryDayMaterial(day, today, cache, (beadsIds) =>
      readBeadsIssuesById(cwd, beadsIds),
    )
    return result.kind === "ok" ? readDiaryDayWithRecent(cwd, result.day) : undefined
  })
  if (built.kind === "unavailable") {
    process.stderr.write("その日の成果が読めない、または終えたタスクが無い\n")
    return 1
  }
  const { request } = built

  mkdirSync(out, { recursive: true })
  writeFileSync(path.join(out, "request.txt"), request.requestText)

  const paragraphs: TrialParagraph[] = []
  const write = createDiaryWriter({
    now: clock,
    save: (paragraph) => {
      paragraphs.push({
        body: paragraph.body,
        expression: paragraph.expression,
        bookmark: paragraph.bookmark,
        dayName: paragraph.dayName,
        abilities: paragraph.abilities,
      })
      return Promise.resolve(true)
    },
    readContext: () => ({
      persona: pack.persona ?? "",
      expressions: expressionChoices(pack.definition),
      writer: { pack: pack.name, name: pack.definition?.name ?? pack.name },
      cwd,
      env: process.env,
    }),
    query: (query, intake, onEvent, signal) =>
      queryDiary(query, countingIntake(intake), onEvent, signal, {
        record: () => undefined,
        now: clock,
      }),
  })

  const droppedIds = new Set(
    request.doneTasks.filter((task) => task.dropped).map((task) => task.id),
  )
  let rejectedCount = 0
  let rejectedWithDroppedId = 0
  /** 拒まれた回数と、拒まれた呼び出しに取り下げの ID が入っていた回数だけを数える（文面は見ない）。 */
  function countingIntake(intake: DiaryIntake): DiaryIntake {
    return {
      submit: async (submission) => {
        const verdict = await intake.submit(submission)
        if (verdict.kind === "rejected") {
          rejectedCount += 1
          if (submission.abilities.some((ability) => droppedIds.has(ability.taskId))) {
            rejectedWithDroppedId += 1
          }
        }
        return verdict
      },
    }
  }

  const startedAt = clock()
  await write(request, () => undefined, new AbortController().signal)
  const elapsedMs = clock() - startedAt

  writeFileSync(path.join(out, "diary.json"), JSON.stringify(paragraphs))
  const measure = measureTrial({
    requestText: request.requestText,
    doneTasks: request.doneTasks,
    elapsedMs,
    paragraphs,
    rejections: { count: rejectedCount, withDroppedId: rejectedWithDroppedId },
  })
  process.stdout.write(`${measureLines(measure).join("\n")}\n`)
  return measure.outcome === "written" ? 0 : 1
}

process.exitCode = await main(process.argv.slice(2))
