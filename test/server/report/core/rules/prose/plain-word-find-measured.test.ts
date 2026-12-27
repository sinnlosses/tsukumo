import { describe, expect, it } from "vitest"

import type { ReportDraft } from "../../../../../../src/server/report/core/rules/draft.ts"
import {
  measuredWordSpellingsIn as measuredOf,
  measuredWordSpellingsInSpeech,
  plainWordSpellingsInSpeech,
} from "../../../../../../src/server/report/core/rules/prose/plain-word-find.ts"
import { reportViolations } from "../../../../../../src/server/report/core/rules/report-violation.ts"
import { reportOutline } from "../../../../../../src/shared/report/report-outline.ts"
import { draft, reportDraftText } from "../../../../../fixture/report-draft-block.ts"
import { checkedUserPlainWord } from "../../../../../fixture/user-plain-word.ts"

const measuredWordSpellingsIn = (report: ReportDraft) =>
  measuredOf(report, reportOutline(report.components))

describe("単語分割で照合する語", () => {
  it.each([
    ["塊", "本文の塊を並べる", "金塊を運ぶ"],
    ["札", "札を並べる", "名札を付ける"],
    ["帯", "帯の色", "携帯で見る"],
    ["面", "面を描く", "画面を開く"],
    ["葉", "葉を並べる", "言葉を選ぶ"],
    ["段", "次の段へ進む", "段落を読む"],
    ["棚", "棚に入れる", "本棚を整理する"],
    ["柱", "柱の幅", "電柱の影"],
    ["包み", "包みの中", "包み込む"],
    ["口", "口の位置", "入口の位置"],
    ["合図", "合図を待つ", "試合図解"],
    ["箱", "箱の名前", "箱庭の設計"],
  ])("「%s」は「%s」で見つけ、「%s」では見つけない", (spelling, found, notFound) => {
    expect(measuredWordSpellingsInSpeech(found)).toEqual([spelling])
    expect(measuredWordSpellingsInSpeech(notFound)).not.toContain(spelling)
  })

  it.each(["名札", "画面", "段落", "言葉", "携帯"])("1語の熟語「%s」の中の字は数えない", (word) => {
    expect(measuredWordSpellingsInSpeech(`${word}の確認`)).toEqual([])
  })
})

describe("語幹で照合する和語の動詞", () => {
  it.each([
    ["確かめる", "結果を確かめた"],
    ["直す", "設定を直す"],
    ["足す", "行を足す"],
    ["足りる", "容量が足りない"],
    ["済む", "作業が済んだ"],
    ["打つ", "コマンドを打つ"],
    ["撮る", "画面を撮る"],
    ["起こす", "プロセスを起こす"],
    ["頼む", "作業を頼む"],
    ["省く", "説明を省く"],
    ["載せる", "表に載せる"],
    ["揃える", "形を揃える"],
    ["畳む", "一覧を畳む"],
    ["絞る", "対象を絞る"],
    ["寄せる", "部品に寄せる"],
    ["積む", "ドラフトを積む"],
    ["外す", "対象から外す"],
    ["消す", "ファイルを消す"],
    ["作る", "関数を作る"],
    ["変える", "設定を変える"],
    ["調べる", "原因を調べる"],
    ["使う", "関数を使う"],
    ["選ぶ", "案を選ぶ"],
    ["比べる", "前後を比べる"],
    ["分ける", "ファイルを分ける"],
    ["試す", "別の案を試す"],
    ["測る", "時間を測る"],
    ["止める", "処理を止める"],
    ["始める", "作業を始める"],
    ["終える", "作業を終える"],
    ["見つける", "原因を見つける"],
    ["増える", "件数が増える"],
    ["減る", "件数が減る"],
    ["通る", "テストが通る"],
    ["落ちる", "テストが落ちる"],
    ["遅れる", "応答が遅れる"],
    ["重なる", "表示が重なる"],
    ["束ねる", "行を束ねる"],
    ["気づく", "違いに気づく"],
    ["速く", "処理を速くする"],
    ["決める", "方針を決める"],
    ["渡す", "引数を渡す"],
    ["送る", "main へ送る"],
    ["取り合う", "ロックを取り合う"],
  ])("「%s」は「%s」で見つける", (spelling, found) => {
    expect(measuredWordSpellingsInSpeech(found)).toEqual([spelling])
  })
})

describe("照合の順", () => {
  it("許容リストの語は計測に数えない", () => {
    expect(
      measuredWordSpellingsInSpeech(
        "設定の読み込みと関数の呼び出しの戻り値を、絞り込みと始め方で確認",
      ),
    ).toEqual([])
  })

  it("差し戻しの段階の複合語の綴りに当たった箇所は、計測に数えない", () => {
    expect(plainWordSpellingsInSpeech("使用量の札を表示")).toEqual(["使用量の札"])
    expect(measuredWordSpellingsInSpeech("使用量の札を表示")).toEqual([])
  })

  it("計測の段階の複合語の綴りに当たった箇所は、短い綴りに数えない", () => {
    expect(measuredWordSpellingsInSpeech("寄せる段の確認")).toEqual(["寄せる段"])
  })

  it("コードと引用の中は見ない", () => {
    expect(measuredWordSpellingsInSpeech("`札` を表示\n\n> 段を確認")).toEqual([])
  })

  it("本文の地の文の計測の段階の語を、表の順に返す", () => {
    expect(measuredWordSpellingsIn(draft([reportDraftText("架空の札を確かめた。")]))).toEqual([
      "確かめる",
      "札",
    ])
  })
})

describe("計測の段階の語だけの本文", () => {
  it("plain-word の違反にならない（差し戻さない）", () => {
    expect(
      reportViolations(draft([reportDraftText("架空の札を確かめた。")])).filter(
        (violation) => violation.kind === "plain-word",
      ),
    ).toEqual([])
  })
})

describe("利用者が登録した語", () => {
  const USER_WORD = checkedUserPlainWord("架空語彙")

  it("渡すと、本文とセリフの計測の段階に表の語のあとで出る", () => {
    const report = draft([reportDraftText("架空語彙を確かめた。")])

    expect(measuredOf(report, reportOutline(report.components), [USER_WORD])).toEqual([
      "確かめる",
      "架空語彙",
    ])
    expect(measuredWordSpellingsInSpeech("架空語彙を確かめた", [USER_WORD])).toEqual([
      "確かめる",
      "架空語彙",
    ])
  })

  it("差し戻しの段階の語と同じ綴りなら、差し戻し側にだけ出る", () => {
    const text = "架空のセリフで再演する"

    expect(plainWordSpellingsInSpeech(text)).toEqual(["再演"])
    expect(measuredWordSpellingsInSpeech(text, [checkedUserPlainWord("再演")])).toEqual([])
  })

  it("計測の段階の語と同じ綴りなら、表の照合のとおり1度だけ出る", () => {
    expect(measuredWordSpellingsInSpeech("名札と札", [checkedUserPlainWord("札")])).toEqual(["札"])
  })

  it("漢字1字の語は、熟語の中には当たらず、単独の語に当たる", () => {
    const words = [checkedUserPlainWord("器")]

    expect(measuredWordSpellingsInSpeech("容器を開ける", words)).toEqual([])
    expect(measuredWordSpellingsInSpeech("器を開ける", words)).toEqual(["器"])
  })

  it("渡さなければ、登録した語は計測に出ない", () => {
    expect(measuredWordSpellingsInSpeech("架空語彙を確かめた")).toEqual(["確かめる"])
  })
})
