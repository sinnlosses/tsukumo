// 本文の地の文の述語を、熟語の定訳がある和語の動詞と、漢語・カタカナ語のサ変に分けて数える。

import { sumBy } from "remeda"

import type { ReportOutline } from "../../../../shared/report/report-outline.ts"
import type { ReportDraft } from "../rules/draft.ts"
import { reportProseSegmentsOf } from "../rules/prose/plain-word-find.ts"
import type { PredicateCounts } from "./report-usage-record.ts"

const WAGO_VERBS = [
  /確かめ/gu,
  /(?<![きぎしじちにびみりいえけせてねべめれ見])直[すしせさそ]/gu,
  /(?<![不満補充])足[すしせさそ]/gu,
  /足り/gu,
  /(?<!\p{Script=Han})済[まみむめん]/gu,
  /(?<!\p{Script=Han})打[つちっ]/gu,
  /撮[るっりれら]/gu,
  /起[こき][すしさせるた]/gu,
  /(?<![依信])頼[むまみんめ]/gu,
  /省[くいきけか]/gu,
  /載[せっる]/gu,
  /(?:揃|そろ)[えうっ]/gu,
  /畳[むまみんめ]/gu,
  /絞[るっりら]/gu,
  /寄せ/gu,
  /積[むまみんめ]/gu,
  /(?<!\p{Script=Han})外[すしさせれ]/gu,
  /(?<!り)消[すしさせえ]/gu,
  /作[るっりられ]/gu,
  /変[えわ]/gu,
  /調べ/gu,
  /使[うっいわえ]/gu,
  /選[ぶびんばべ]/gu,
  /比べ/gu,
  /分[けか][るたてれっら]/gu,
  /試[すしさせ]/gu,
  /測[るっりら]/gu,
  /(?<!\p{Script=Han})止[めま]/gu,
  /(?<!\p{Script=Han})始[めま]/gu,
  /(?<!\p{Script=Han})終[えわ]/gu,
  /見つ[けか]/gu,
  /増[えや]/gu,
  /減[るっらり]/gu,
  /(?<!\p{Script=Han})通[るっらりす]/gu,
  /(?<!\p{Script=Han})落[ちと]/gu,
  /遅[れら]/gu,
  /重[なね]/gu,
  /束ね/gu,
  /気[づ付]/gu,
  /速く/gu,
  /(?<!\p{Script=Han})決[めま]/gu,
  /(?<!\p{Script=Han})渡[すしさせ]/gu,
  /(?<!\p{Script=Han})送[るっりら]/gu,
  /取り合/gu,
] as const satisfies readonly RegExp[]

const SAHEN =
  /(?:\p{Script=Han}{2,}|[ァ-ヶー]{2,})(?:する|した|して|し、|し。|します|しました|しない|せず|でき|され|させ|済み|完了|成功|失敗)/gu

/** 実行時の語彙の検査と同じ地の文の断片ごとに数えて足す。強調などで断片に分かれた述語は数えない。 */
export function predicateCountsOf(
  report: Pick<ReportDraft, "conclusion" | "favor">,
  outline: ReportOutline,
): PredicateCounts {
  const segments = reportProseSegmentsOf(report, outline)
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
