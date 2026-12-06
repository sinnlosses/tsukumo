// 本文とセリフの地の文の述語を、熟語の定訳がある和語の動詞と、漢語・カタカナ語のサ変に分けて数える。

import { sumBy } from "remeda"

import type { ReportOutline } from "../../../../shared/report/report-outline.ts"
import type { ReportDraft } from "../rules/draft.ts"
import { PLAIN_WORDS } from "../rules/plain-word.ts"
import { proseSegmentsOf, reportProseSegmentsOf } from "../rules/prose/plain-word-find.ts"
import type { PredicateCounts } from "./report-usage-record.ts"

const WAGO_VERBS = PLAIN_WORDS.flatMap((word) => (word.match === "stem" ? [word.pattern] : []))

const SAHEN =
  /(?:\p{Script=Han}{2,}|[ァ-ヶー]{2,})(?:する|した|して|し、|し。|します|しました|しない|せず|でき|され|させ|済み|完了|成功|失敗)/gu

/** 実行時の語彙の検査と同じ地の文の断片ごとに数えて足す。強調などで断片に分かれた述語は数えない。 */
export function predicateCountsOf(
  report: Pick<ReportDraft, "conclusion" | "favor">,
  outline: ReportOutline,
): PredicateCounts {
  return countsInSegments(reportProseSegmentsOf(report, outline))
}

/** `speak` のセリフを、実行時の語彙の検査と同じ地の文の断片ごとに数えて足す。 */
export function predicateCountsInSpeech(text: string): PredicateCounts {
  return countsInSegments(proseSegmentsOf(text))
}

function countsInSegments(segments: readonly string[]): PredicateCounts {
  return {
    wagoVerbCount: sumBy(segments, (segment) =>
      sumBy(WAGO_VERBS, (pattern) => matchCount(segment, pattern)),
    ),
    sahenCount: sumBy(segments, (segment) => matchCount(segment, SAHEN)),
  }
}

function matchCount(text: string, pattern: RegExp): number {
  return [...text.matchAll(pattern)].length
}
