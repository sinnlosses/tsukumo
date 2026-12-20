// 本文の組み方が `slides` のセッションで、`report` の書き手に見せる文面のうち、`sections` の文面と差し替える分。

import {
  MAX_SLIDE_HEADING,
  MAX_SLIDE_TEXT,
  MIN_FIGURE_PROSE_CHARS,
  MIN_FIGURE_STEPS,
  MIN_FIGURE_TABLE_ROWS,
} from "../../../../shared/report/report-limit.ts"
import type { FigurePreference } from "../../../../shared/session/session-default.ts"
import { PART_CARD_TOOL_NAME } from "../../../core/tsukumo-tool-name.ts"
import { REPORT_NOTATION_PROMPT } from "./report-notation.ts"
import { LEAD_PART_USES } from "./report-tool.ts"

/** `REPORT_TOOL_DESCRIPTION` の描く順と部品の名指しを、スライドの並びにした説明。 */
export const SLIDES_REPORT_TOOL_DESCRIPTION =
  "ターンのレポートをメインビューに出す。task → conclusion → keyFigures → checks → Slide の並び → retrospective → favor の順に描き、" +
  "そのあと closing のセリフが吹き出しに出る。" +
  "差し戻しのあとで省略した Report の欄は、同じターンの直前の呼び出しの値を引き継ぐ。" +
  "書き方は「レポートの記法（tsukumo）」のセクションに従う。" +
  "本文は日本語で書く（識別子・パス・コマンド・コードは英語のままでよい）。\n" +
  `部品（Report・Slide を含む）の欄の細かい書き方と例は ${PART_CARD_TOOL_NAME} のカードにだけ掲載される。` +
  "このセッションで初めて使用する部品は、置く前に部品の名前を指定してカードを引く。"

export const SLIDES_A2UI_COMPONENTS_DESCRIPTION =
  "レポートを A2UI の部品の平らな一覧で書く。根は id が root の Report で、結論ほかの欄は Report の props に書き、children に Slide の ID を並べる。" +
  "Slide の visual・text・details は内容部品か配置の部品の ID。呼び直すときも一覧を全部渡す。"

export const REPORT_SLIDE_DESCRIPTION =
  "結論のあとの根拠・比較・手順の1枚。見出しはそのスライドの結論の1文で、図か表を visual、本文の Paragraph を text、本文に収まらない根拠を details に置く。" +
  "部品の文字で効くのはインラインの記法だけ"

/**
 * `Slide` の `visual` の説明。`reportFigureDescription` の主役の部品と図を置く条件を、1枚目のスライドの `visual` の語で言う。
 */
export function slideVisualDescription(preference: FigurePreference): string {
  const head =
    "図か表の部品の ID を1つ（散文は置かない）。図も表も無ければ省く。1枚目のスライドの visual が主役。" +
    `題材が次に当たれば、図の設定によらずその部品を1枚目の visual に置く: ${Object.values(LEAD_PART_USES).join("・")}。` +
    "主役が数値や分岐を描かない部品（CauseChain・OptionCompare・Decisions など）なら、3つ以上の数値は Chart、分岐は Graph で後のスライドに添えてよい。"
  const parts = "図の部品（image・mermaid・graph・svg・timeline・compare・chart・stats・plot）"
  const notFigure = "表（Table）・箇条書きは図の部品ではない。"
  const conditions =
    "名前が3つ以上出てきてつながる・流れや分岐がある・主体どうしのやり取りの順や状態遷移がある・構造の前後がある・数が3つ以上ある"
  if (preference === "text") {
    return (
      `${head}利用者は文を主に読む設定なので、次のどれかがあるスライドでなければ visual に図は置かない: ${conditions}。` +
      `あるスライドの visual には${parts}を置いてよい。${notFigure}`
    )
  }
  return (
    `${head}利用者は図を主に読む設定。次のどれかがあれば1枚目の visual に${parts}を置く: ${conditions}。${notFigure}` +
    `図にできる材料（${String(MIN_FIGURE_TABLE_ROWS)}行以上の表・${String(MIN_FIGURE_STEPS)}項目以上の番号つきの手順・流れや前後の部品・${String(MIN_FIGURE_PROSE_CHARS)}字以上の文）を図にせずスライドに置き、1枚目の visual に図が無いと差し戻す。` +
    "図を先に決定し、表と文は図に載らない細部だけにする。"
  )
}

const SECTION_PRINCIPLE_LINE = "- **`Section` には見出しを付ける。** 3〜4行の本文は見出しを省略する"

const SLIDE_PRINCIPLE_LINE =
  `- **\`Slide\` の見出しはそのスライドの結論の1文（${String(MAX_SLIDE_HEADING)}字まで）。** ` +
  `本文は text の \`Paragraph\` 1つで ${String(MAX_SLIDE_TEXT)} 字まで（インラインコードの中も数える）。収まらない根拠は details に置く`

/** `REPORT_NOTATION_PROMPT` の原則の `Section` の行だけを、スライドの行に置き換えた記法。 */
export const SLIDES_REPORT_NOTATION_PROMPT = replacedPrincipleLine(REPORT_NOTATION_PROMPT)

function replacedPrincipleLine(notation: string): string {
  if (!notation.includes(SECTION_PRINCIPLE_LINE)) {
    throw new Error("レポートの記法に、スライドの行へ置き換える Section の原則の行が無い")
  }
  return notation.replace(SECTION_PRINCIPLE_LINE, SLIDE_PRINCIPLE_LINE)
}

/** `Slide` の部品カードにだけ載せる、スライドの組み方と部品の aside の書き方。 */
export const SLIDE_CARD_NOTE =
  "スライドは 見出し → visual → text → 検証の帯 → details（閉じた「詳しく」）の順に描かれる。" +
  "見出しは語ではなく結論の1文にし、図も表も無いスライドは visual を省いて見出しと text だけにする。" +
  "根拠を独立した結論として言えるなら、スライドを分けてよい。" +
  "差が小さい数は棒にせず、Table の前から後のセルで前と後を並べる。" +
  "部品の aside にどこを見るか・部品全体への注を1行で書くと、本文の流れの外（本文の右の余白）に置く。"

/** `Slide` の `visual` の部品カードの注。主役の描かれる位置と作業のレポートの最小形を、1枚目の `visual` の語で言う。 */
export const SLIDE_VISUAL_CARD_NOTE =
  "1枚目のスライドの visual が主役で「図1」として描かれ、後のスライドの図の番号はそのあとに続く。" +
  "作業のレポートの最小の形は、1枚目の visual に図1つと、後のスライドに表か箇条書き。" +
  "主の図は種類で決まる: 画面は前後のスクリーンショット（前後の無い新しい画面で場面を並べるなら Shots）、数は前後を重ねた chart（同じ対象を繰り返し測った値の並びなら Samples）、構造は前後の構成図、不具合は前後と原因の流れ（原因の連鎖を段ごとの根拠と確度で書くなら CauseChain）、案の比較は OptionCompare（今と採ったあとの対なら compare）、決定の記録は Decisions、" +
  "調べものは問いごとの所見（全部の項目に question を書いた Claims）、時間の順は分かったことの図1枚、止めたときは HaltPoint（steps の段階は notDone に書かない）、タスクを登録したときは TaskGraph（ID と依存の対だけ）、戻せない操作の前は今としたあと。" +
  "対の見出しは題材に合わせて読み替える（今｜採ったあと、狙い｜今、今｜したあと。compare の heading）。" +
  "調べものや短い答えのように対にならない題材は、無理に対へ寄せない。"

/** `Report` の部品カードの注のうち、`slides` でスライドの並びと1枚目の `visual` の語に言い直すもの。 */
export const SLIDES_REPORT_FIELD_CARD_NOTES = {
  task:
    "タスクID・作業の名前・終わり方・種類を渡すと、結論の上にタスク見出し行と作業の名前の見出しが描かれる（変更の量は tsukumo が git から数える）。" +
    "genre を入れると、スライドをその種類の既定の並びで書く（スライドの数は縛らない）。" +
    "work: 変化 → 証拠 → 変更の要所 → 限界と変えていないもの → お願い。" +
    "decision: 決めたこと → 理由と採らなかった案（options）→ 結果 → 未決。" +
    "research: 分かったこと → 根拠（出典か path:line）→ 何を意味するか → 確かめていないこと（claims）→ 次。" +
    "status は research、diagnosis・timeline・structure・screen は work の並び。" +
    "stopped は種類によらず1枚目の visual を HaltPoint にし、利用者に頼むことは favor にも書く。" +
    "genre を省くと並びは縛らない。タスクに紐付かないターンでは task を省く。",
  keyFigures:
    "結論の判断に効く数だけを3〜4個、結論の直下にカードで並べる。3つに満たなければ省いて結論の文に入れる。" +
    "checks の figure・1枚目のスライドの visual（図1）に出る数と、作業の規模の数（ファイル数・コミット数・撮った幅）は載せない（checks と同じ数だけのカードは描かれない）。" +
    "項目の形と欄の書き方は Stats の items と同じ（Stats のカードに載る）。目標があれば target と better、差は targetGap。",
  checks:
    "結論の下に総括行と、落ちた・確かめていない項目の行で描かれ、通った項目は畳む。" +
    "結果の数は figure に、打ったコマンドは command に分ける。" +
    "label・figure・detail・howToVerify は素の文字で描かれる。" +
    "supports には、その行が裏づけるスライド（Slide）の id を並べる。帯はそのスライドの本文の下・details の上に出る。" +
    "完了条件でない計測値の目標未達を ng にすると、finished が差し戻されて outcome が stopped になり、進み具合の見出しが「止めました」、次の一手が再開の依頼になる。",
} as const
