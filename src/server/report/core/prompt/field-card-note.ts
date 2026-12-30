// Report・Section の部品カードにだけ載る、欄の細かい書き方。
// 毎ターンの文脈に載る短い説明は `REPORT_FIELD_DESCRIPTIONS` が持つ。

import { CITABLE_FIELDS_PHRASE } from "../../../../shared/report/report-citation.ts"
import type { REPORT_FIELD_DESCRIPTIONS } from "./report-tool.ts"

/**
 * `Report` の欄の細かい書き方。`Report` の部品カードにだけ、{@link REPORT_FIELD_DESCRIPTIONS} のあとに載る。
 * 報告の種類ごとの既定の節の並び（`task`）と、利用者へのお願いの書き方（`favor`）はここだけが持つ。
 * `retrospective` はどのワークフローのフェーズかは見ず、欄があるときだけ描く。
 * `waitingLine` を出す時刻と回数は tsukumo が決める（`waitingLineDueAt`）ので、ここでは何を言うかだけを言う。
 * `title` で利用者の `/rename` を上書きしない判断はモデルに任せず、`decideSessionTitle` が持つ。
 * `sessionSummary` の値は transcript の `report` の入力に残り、切り替え画面はそれを読み戻す（tsukumo は別の場所へ書き出さない）。
 */
export const REPORT_FIELD_CARD_NOTES = {
  task:
    "タスクID・作業の名前・終わり方・種類を渡すと、結論の上にタスク見出し行と作業の名前の見出しが描かれる（変更の量は tsukumo が git から数える）。" +
    "genre を入れると、sections のセクションをその種類の既定の並びで書く（セクションの数は縛らない）。" +
    "work: 変化 → 証拠 → 変更の要所 → 限界と変えていないもの → お願い。" +
    "decision: 決めたこと → 理由と採らなかった案（options）→ 結果 → 未決。" +
    "research: 分かったこと → 根拠（出典か path:line）→ 何を意味するか → 確かめていないこと（claims）→ 次。" +
    "status は research、diagnosis・timeline・structure・screen は work の並び。" +
    "stopped は種類によらず主役を HaltPoint にし、利用者に頼むことは favor にも書く。" +
    "genre を省くと並びは縛らない。タスクに紐付かないターンでは task を省く。",
  workPlanClosing:
    "フェーズの閉じ方。同じ依頼で work_plan を渡したとき、task.outcome か残りのフェーズから tsukumo が決めるので、迷うときだけ入れる。" +
    "finished（全部終えた。残りのフェーズは飛ばした印でプログレスバーを全部済みにする）/ " +
    "stopped（途中で止めた。プログレスバーは今のフェーズのまま残る）。" +
    "task.outcome が finished なら finished、stopped・awaiting-answer なら stopped、task が無く2つ以上残っていれば stopped。" +
    "最後のフェーズにいて task も無いときは決められないので入れる。ワークプランの無い依頼では省く。",
  keyFigures:
    "結論の判断に効く数だけを3〜4個、結論の直下にカードで並べる。3つに満たなければ省いて結論の文に入れる。" +
    "checks の figure・figure（図1）に出る数と、作業の規模の数（ファイル数・コミット数・撮った幅）は載せない（checks と同じ数だけのカードは描かれない）。" +
    "項目の形と欄の書き方は Stats の items と同じ（Stats のカードに載る）。目標があれば target と better、差は targetGap。",
  keyFigureConditions:
    "keyFigures の数をどの条件で計測したか。時間・大きさ・割合のように計測した値のカードがあるときだけ付け、件数・規模の数だけなら渡さない。" +
    "runs（回数）・subject（対象）・method（手段。コマンドや道具）は必須で、at（時刻）は省ける。" +
    "数のカードの直下に「計測条件」の1行で描かれる。keyFigures が無ければ渡さない（差し戻す）。",
  figure:
    "checks の下・sections の上に「図1」として描かれ、sections の図の番号はそのあとに続く。" +
    "作業のレポートの最小の形は、ここに図1つと、sections に表か箇条書き。" +
    "主の図は種類で決まる: 画面は前後のスクリーンショット（前後の無い新しい画面で場面を並べるなら Shots）、数は前後を重ねた chart（同じ対象を繰り返し測った値の並びなら Samples）、構造は前後の構成図、不具合は前後と原因の流れ（原因の連鎖を段ごとの根拠と確度で書くなら CauseChain）、案の比較は OptionCompare（今と採ったあとの対なら compare）、決定の記録は Decisions、" +
    "調べものは問いごとの所見（全部の項目に question を書いた Claims）、時間の順は分かったことの図1枚、止めたときは HaltPoint（steps の段階は notDone に書かない）、タスクを登録したときは TaskGraph（ID と依存の対だけ）、実行する手順は Procedure、戻せない操作の前は今としたあと。" +
    "対の見出しは題材に合わせて読み替える（今｜採ったあと、狙い｜今、今｜したあと。compare の heading）。" +
    "調べものや短い答えのように対にならない題材は、無理に対へ寄せない。",
  retrospective:
    "振り返りのフェーズがあったときだけ渡す。見出し「振り返り」のセクションとして最後に描く。",
  notDone:
    "タスクで手を付けなかった作業があるときだけ、1要素1件で並べる。" +
    "確かめなかった事項は Claims に書き、ここへ写さない。HaltPoint の steps にある未着手・停止の段階は書かない。",
  favor:
    "行動は作業を終えた・止めたあとに残る、書き手が代わりにできないことに限る（2件あってもまとめる）。報告・感想・提案は書かず、行動が無ければ省く。" +
    "利用者が考えずに手を動かせる形にする。打つコマンドは、写してそのまま打てる全文を言語つきのコードブロックに書く（パス・版・ブランチ名を埋め、プレースホルダーを残さない）。" +
    "開く場所・押す操作は場所と名前を書く。" +
    "順番があるときは Markdown の番号つきの並び（行頭の `1.`）で1行1手にし、手ごとのコマンドは項目の下に3字下げてコードブロックで置く。",
  favorOptions:
    "利用者が選ぶ案をカードで並べる。draft は利用者が送る文の形で書く。result は選ぶと何が起きるかを短く言う。" +
    "戻せない操作を含む案は irreversible を付け、わけは favor の本文に書く。recommended は1つまで。favor が無ければ渡さない。" +
    "同じ比較を OptionCompare に重ねて描かない。",
  checks:
    "結論の下に総括行と、失敗・停止・未確認の項目の行で描かれ、通過の項目は畳む。" +
    "結果の数は figure に、打ったコマンドは command に分ける。" +
    "label・figure・detail・howToVerify は素の文字で描かれる。" +
    "supports には、その行が裏づける節（Section）の id を並べる。" +
    "完了条件でない計測値の目標未達を ng にすると、finished が差し戻されて outcome が stopped になり、進み具合の見出しが「止めました」、次の一手が再開の依頼になる。",
  sources:
    "id は英小文字か数字で始まる16字までで、s1 から振る。本文は主張の直後に {{cite: s1}}、複数は {{cite: s1 s2}} と指す。" +
    `置ける欄は ${CITABLE_FIELDS_PHRASE} で、結論・見出し・keyFigures・checks・favor には置かない。` +
    "番号は描く側が初出の順に振るので書かない。使い分け: 外の文書の裏づけは番号、開かせたい場所はリンク、部品のどこを見るかは aside。",
  terms:
    "term は本文に出る字そのもの、note は何であるかを1文で書く（言い直し・出典は書かない）。" +
    "注はレポートごとに閉じるので、前のレポートで付けた語も要れば書き直す。",
  title:
    "セッションの中心の話題が変わったときだけ新しい題を渡し、変わっていなければ省く。" +
    "/clear のあとの新しいセッションには前の題が残っていることがあるので、要約の中心と違うなら付け直す。",
  sessionSummary:
    "このセッションでここまでにしたことの要約で、セッションの切り替え画面に出る（レポートには描かれない）。" +
    "変えたいときだけ、前の要約を踏まえて全体を書く。一度も書かないうちは、省くと直近5ターンの結論の1文目の箇条が要約になる。" +
    "書くなら中立の文体の日本語で2〜3段落、段落は空行で区切る。残っていることは要約に書かず sessionRemaining に書く。",
  sessionRemaining:
    "次のセッションで最初に続ける作業を1文で言う。notDone の項目と Claims の未確認を並べ直さない。書き出しに「残り：」は付けない。" +
    "始め方の一覧の「前回の続き」のカードの題と、次のセッションへ送る依頼の文になる。" +
    "空白でない文は、このレポートの次の一手に「続ける」（止めたレポートでは「再開する」）のカードとして出る（無いことを書いた文もカードになる）。favorOptions があるレポートでは出ない。",
  continueRequest:
    "そのカードを押すと利用者の入力欄へそのまま入る。利用者がそのまま送る依頼の文（〜して の形）で書く。",
  nextSteps:
    "押すと draft が利用者の入力欄へ入る（送らない）。" +
    "favorOptions を渡すレポートでは書かない（区画が出ない）。" +
    "レポートの中身と利用者のこれまでの依頼の流れから、次に頼みそうで、頼むと実際に作業が進むものを選ぶ" +
    "（例: 見つけた隣の不具合を直す・検証で残った注に対処する・変えた画面を別の幅でも撮る・決めた案をタスクにする・同じ直しをほかの箇所へ広げる）。" +
    "検証の結果を報告させるだけの依頼（「確かめた」「違った」）、continueRequest・favorOptions と同じ依頼、Claims の未確認・notDone・sessionRemaining と同じ事項、何でも当てはまる依頼（「ほかに改善点を探して」）は書かない。" +
    "タスクを終えたレポートでは、後続のタスクと次のタスクの着手を区画が一覧から並べる。タスクの着手を勧めるなら taskId にその ID を書く（同じタスクのカードはこの勧めに畳まれる）。",
  closing:
    "speak と同じ text と expression。レポートを描いたあとに吹き出しに出る。" +
    "レポートのどこから読むとよいかを、見出しの語か図・表の番号で指して言う。スライドを「2枚目」のような番号で指さない。中身は言い直さない。",
  waitingLine:
    "speak と同じ text と expression。利用者が次の依頼を送らないまましばらく経ったら、吹き出しに1回だけ出る。" +
    "次の一手の候補を言う一言にし（いまの様子があればそれも）、closing とレポートの中身を言い直さない。" +
    "favor やお願いの答え待ちを残したレポートでは、それに応えることを次の一手にし、別のタスクを勧めない。",
} as const satisfies Record<
  | keyof typeof REPORT_FIELD_DESCRIPTIONS
  | "figure"
  | "workPlanClosing"
  | "keyFigures"
  | "keyFigureConditions",
  string
>

/** `Section` の部品カードにだけ載せる、部品の fold・aside の書き方。 */
export const REPORT_SECTIONS_CARD_NOTE =
  "節は主張の見出し・図・注記（図の直後に2行まで）の順で書き、変えていないことは「変えていないこと」の見出しの節に分ける。" +
  "差が小さい数は棒にせず、Table の前から後のセルで前と後を並べる。" +
  "部品の fold に見出しを書くと畳んで描く（畳んでも結論が通る部品だけ）。" +
  "部品の aside にどこを見るか・部品全体への注を1行で書くと、本文の流れの外（本文の右の余白）に置く。"
