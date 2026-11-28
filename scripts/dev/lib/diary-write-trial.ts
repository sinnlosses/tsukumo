// 日記の試し書きの数の組み立て。依頼文と日記の全文は数に畳み、本文そのものは返さない。

import path from "node:path"

import type { DiaryDayTask } from "../../../src/server/diary/core/diary-tool.ts"
import type { DiaryBookmark } from "../../../src/shared/diary/diary.ts"

/** 書き手が保存の口へ渡した1段落（受け付けを通ったもの）。 */
export type TrialParagraph = {
  readonly body: string
  readonly expression: string
  readonly bookmark: DiaryBookmark
}

export type TrialMeasure = {
  readonly requestChars: number
  readonly elapsedMs: number
  readonly outcome: "written" | "failed"
  readonly bodyChars: number
  /** しおりに選んだタスクが、依頼の終えたタスクの一覧で何番目か（1始まり）。無ければ undefined。 */
  readonly bookmarkPosition?: number
  readonly doneCount: number
  readonly expression?: string
}

/** 文字はコードポイントで数える（本番の本文の上限と同じ数え方）。 */
export function measureTrial(params: {
  readonly requestText: string
  readonly doneTasks: readonly DiaryDayTask[]
  readonly elapsedMs: number
  readonly paragraphs: readonly TrialParagraph[]
}): TrialMeasure {
  const written = params.paragraphs.at(-1)
  const base = {
    requestChars: [...params.requestText].length,
    elapsedMs: params.elapsedMs,
    doneCount: params.doneTasks.length,
  }
  if (written === undefined) {
    return { ...base, outcome: "failed", bodyChars: 0 }
  }
  const { bookmark } = written
  const position =
    bookmark.kind === "placed"
      ? params.doneTasks.findIndex((task) => task.id === bookmark.taskId) + 1
      : 0
  return {
    ...base,
    outcome: "written",
    bodyChars: [...written.body].length,
    ...(position > 0 ? { bookmarkPosition: position } : {}),
    expression: written.expression,
  }
}

/** 標準出力へ出す行。数と語だけで、本文は入らない。 */
export function measureLines(measure: TrialMeasure): readonly string[] {
  return [
    `依頼文の字数: ${String(measure.requestChars)}`,
    `所要: ${(measure.elapsedMs / 1000).toFixed(1)} 秒`,
    `受け付けの結果: ${measure.outcome === "written" ? "受け付けた" : "書けなかった"}`,
    `本文の字数: ${String(measure.bodyChars)}`,
    `しおり: ${
      measure.bookmarkPosition === undefined
        ? "なし"
        : `${String(measure.bookmarkPosition)} 番目（${String(measure.doneCount)} 件中）`
    }`,
    `表情: ${measure.expression ?? "-"}`,
  ]
}

/** `out` がリポジトリの中（根そのものを含む）を指すか。 */
export function isInsideRepository(out: string, repositoryRoot: string): boolean {
  const relative = path.relative(path.resolve(repositoryRoot), path.resolve(out))
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))
}
