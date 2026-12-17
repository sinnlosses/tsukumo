// `work_plan` ツール（ワークプラン）の説明文と、呼ぶ条件・フェーズの切り方の規約と、handler が返す文。
// ツールは仕事のときだけ載り、規約も仕事の `systemPrompt` の append にだけ入る。

import { bandPositionText, delegatedRangeLine } from "./band-position.ts"
import type { WorkPlanReview, WorkPlanVerdict } from "./work-plan-review.ts"

/** モデルに見せる `work_plan` ツールの説明。呼ぶ条件は「ワークプラン（tsukumo）」のセクションが持つ。 */
export const WORK_PLAN_TOOL_DESCRIPTION =
  "作業のワークプラン（フェーズの並びと今の位置）を画面に出す。フェーズが進むたび・ワークプランを変更したときに、毎回並びごと指定する。" +
  "フェーズは作業のまとまりで切り、ファイル単位・操作単位で切らない。" +
  "進めるときは、完了したフェーズでしたことを必ず phaseSummary に入れる（メインビューに中間レポートとして、その所要とともに出る）。" +
  "委譲するときは、委譲先の範囲を delegatedRange で指定する（範囲の中は委譲先の返却で進み、フェーズの数は返却の値で埋まる）。" +
  "呼ぶ条件は「ワークプラン（tsukumo）」のセクションに従う。"

export const WORK_PLAN_PHASES_DESCRIPTION =
  "フェーズの名前の並び（1つ以上。まとまりが1つなら1つでよい）。" +
  "「今の形を調査する」「ID の変換を両方の形に対応させる」「文書と検証を整合させる」くらいのまとまりで、" +
  "「xxx.ts を修正」のようにファイルや操作で分けない。" +
  '並列のフェーズは、名前の配列（2つ以上・重複しない名前）を1つの要素にして指定する（例: ["調査する", ["サーバを修正する", "画面を修正する"], "検証"]）。' +
  "委譲先がどの順で phase_result を返しても、phase に当たる並列のフェーズが完了する。" +
  "名前の代わりに { id, name } でも指定できる（並列のフェーズの配列の中も同じ）。id を指定するなら全部のフェーズに、重複しない id を指定する。" +
  "レーンを並行に進めるときは、tw plan-phases が出す組の並び（群の要素の id がタスク ID）をそのまま指定する"

export const WORK_PLAN_CURRENT_DESCRIPTION =
  "今の要素の位置（0起点。並列のフェーズの配列は1つの要素として数える）。" +
  "最後のフェーズを閉じるのは report の workPlanClosing で、ここでは閉じない"

export const WORK_PLAN_FINISHED_IN_GROUP_DESCRIPTION =
  "current が並列のフェーズの配列を指すとき、その中で完了した名前。" +
  "1つ完了するたびに名前を追加して呼び、最後の1つを完了する呼び出しでは current を1つ進めてこの欄を空にする。" +
  "配列を指していないときは省略する"

export const WORK_PLAN_PHASE_SUMMARY_DESCRIPTION =
  "完了したフェーズでしたこと・判明したことを2文以内で（目安。記法は report の conclusion と同じ）。" +
  "完了したフェーズが1つ以上あり全部は完了していない呼び出しでは必ず入れる。戻る・組み替えるだけのときは、そこまでで判明したことを書く。" +
  "最後のまとめは report に書く"

export const WORK_PLAN_DELEGATED_RANGE_DESCRIPTION =
  "作業を委譲するときだけ、委譲先のフェーズの範囲。first は委譲先のフェーズ1に当たる位置（phases を平らにした並びで0起点。省略すると current の次）、" +
  "count は委譲先のフェーズの数（委譲先の返却を受けたあとは返却の値で埋まるので省略する）。" +
  "プログレスバーは範囲の前・範囲・範囲の後ろの群ごとに1から数え、範囲の中は委譲先と同じ番号（範囲の先頭が 1）になる。" +
  "範囲の端は並列のフェーズの配列の途中に置かない。委譲しないときは省略する"

export const WORK_PLAN_SKIPPED_PHASES_DESCRIPTION =
  "自分で走らせるフェーズのうち、要らなくて飛ばしたものの名前（完了に数え、プログレスバーで飛ばした印が付く）。" +
  "phases にあり、この呼び出しで完了している名前だけ。毎回の呼び出しで、自分が飛ばしたフェーズをすべて入れる。" +
  "飛ばした呼び出しの phaseSummary には飛ばしたわけを書く。" +
  "委譲先が phase_result で飛ばしたフェーズは入れなくてよい。飛ばさなかったら省略する"

export const WORK_PLAN_ESTIMATE_DESCRIPTION =
  "着手のときに見込みを言ったら、同じ数をここに入れる（所要の見積もり。分の整数）。" +
  "minMinutes は下限、maxMinutes は上限で、どちらも1以上、上限は下限の3倍まで、上限は480以下。" +
  "最初に指定した値だけが記録に残り、あとの呼び出しで出し直しても差し替わらない。見込みを言わない小さな作業では省略する"

/** `CallReview` が差し戻した呼び出しに返す直し方。差し戻しの種類ごとに1つ。 */
const WORK_PLAN_REJECTIONS = {
  malformed:
    "current は 0 から phases の要素の数 − 1 までの整数にする。" +
    "delegatedRange は phases の並びの中に収め、端を並列のフェーズの配列の途中に置かない。" +
    "並列のフェーズの配列は、重ならない2つ以上の名前にする。" +
    "フェーズの id は全部のフェーズに、空白でない重ならない値で渡すか、どのフェーズにも渡さない。" +
    "finishedInGroup には current が指す配列の中の名前だけを、全部にならないように入れる（配列を指していなければ省く）。" +
    "skippedPhases には phases にあり、この呼び出しで済んでいる名前だけを重ねずに入れる。" +
    "estimate は minMinutes・maxMinutes ともに1以上の整数で、minMinutes ≤ maxMinutes ≤ minMinutes × 3、maxMinutes ≤ 480 にする（見込みを言わないなら省く）。直して呼び直すこと。" +
    "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。",
  "summary-missing":
    "済んだフェーズが1つ以上あり全部は済んでいないのに、phaseSummary が無いか空。" +
    "phaseSummary に終えたフェーズのまとめを2文以内で入れて呼び直すこと。" +
    "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。",
  "closed-by-plan":
    "current が phases の要素の数に等しい（全部済みの位置）。" +
    "最後のフェーズにいるあいだはその位置のままにし、全部終えたら work_plan ではなく " +
    "report の workPlanClosing に finished を渡して閉じる。並列のフェーズの配列は1つの要素として数える。" +
    "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。",
  "skipped-phase":
    "同じ並びのまま、1回の呼び出しで2つ以上のフェーズを済ませている。" +
    "間の中間レポートが出なくなるので、1つずつ済ませ（並列のフェーズも finishedInGroup に1つずつ足す。飛ばしたフェーズも1つに数える）、呼び出しごとに終えたフェーズのまとめを " +
    "phaseSummary に入れて呼び直すこと。" +
    "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。",
  "skip-mark-late":
    "skippedPhases に、前の呼び出しで飛ばした印なしに済ませたフェーズの名前が入っている。" +
    "済ませたフェーズをあとから飛ばしたことにしない。その名前を skippedPhases から外して呼び直すこと。" +
    "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。",
  "skip-mark-dropped":
    "前の呼び出しで skippedPhases に入れたフェーズが、まだ済んでいるのに skippedPhases から外れている。" +
    "skippedPhases には、自分が飛ばしたフェーズを毎回すべて入れて呼び直すこと。" +
    "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。",
} as const satisfies Record<Exclude<WorkPlanVerdict["kind"], "accepted" | "carried-lane">, string>

/** `work_plan` の handler が返す文と、差し戻したか。 */
export type WorkPlanAnswer = { readonly text: string; readonly isError: boolean }

/** `work_plan` の呼び出し1つを判定して返す文を決める。 */
export function answerWorkPlanCall(
  review: { readonly judgeWorkPlan: WorkPlanReview["judge"] },
  input: unknown,
): WorkPlanAnswer {
  const verdict = review.judgeWorkPlan(input)
  if (verdict.kind === "carried-lane") {
    return { text: workPlanCarriedLaneRejectionText(verdict.taskIds), isError: true }
  }
  if (verdict.kind !== "accepted") {
    return { text: WORK_PLAN_REJECTIONS[verdict.kind], isError: true }
  }
  const rangeLine = delegatedRangeLine(verdict.plan.delegatedRange)
  const lines = [
    "ok",
    bandPositionText({ kind: "planned", ...verdict.plan }),
    ...(rangeLine === "" ? [] : [rangeLine]),
  ]
  return { text: lines.join("\n"), isError: false }
}

/**
 * ワークプランの規約。呼ぶ条件・`speak` と `report` との並べ方・委譲中のフェーズ・脇の話の受け方を持つ。
 * フェーズの切り方・フェーズのまとめ・並列と飛ばしたフェーズの渡し方・範囲の数え方はツールと引数の説明が持ち、
 * 崩れた呼び出しの直し方・`workPlanClosing` の直し方・作業のツールを拒む条件は差し戻しの文と拒否文が持つ。
 */
export const WORK_PLAN_PROMPT = `## ワークプラン（tsukumo）

\`work_plan\` ツール（\`mcp__tsukumo__work_plan\`）で指定したワークプランは、進み具合のプログレスバーと依頼の手順の一覧に表示される。
**利用者が作業中に「いまどのフェーズにいて、あと何が残っているか」を追跡するためのもの。**

**呼び出すのは、作業をするターンならフェーズの数にかかわらず毎回。** 回答だけ・1回の調査だけの依頼では呼び出さない。
最初の \`work_plan\` は着手の時点で \`current: 0\` で呼び出す。

- **フェーズを進める呼び出しと、その契機の \`speak\` は同じ応答に並べて呼び出す**。\`phaseSummary\` と同じ中身をセリフで反復しない
- **ワークプランを指定した依頼の \`report\` には、フェーズの閉じ方を \`workPlanClosing\` で必ず入れる**（全部完了したら最後のフェーズにいる状態で \`finished\`、途中で停止したら \`stopped\`）。違反すると tsukumo が差し戻す
- **委譲した作業のフェーズは、委譲先の \`phase_result\` で進む**（\`finished\`・\`skipped\` が \`phase\` に該当するフェーズを完了にする）。
  自分の \`work_plan\` では、並びと委譲先の範囲を指定する
  - 計画やレビューをフェーズにするかは自分で決定する
  - **計画を委譲先に依頼する最初の \`work_plan\` は、\`delegatedRange\` を \`{}\` で指定する**（数が未定のあいだは範囲の要素だけが番号を持たず、委譲先の返却では動かない）
  - **計画だけの回は \`phase_result\` を呼び出さないので、範囲のフェーズの数（\`plan-phases --through 計画\` などで Beads から読む）を \`count\` に記述して並びを再構成する。**
    範囲の前後に自分のフェーズ（計画・レビューなど）を配置してよい。
    範囲を初めて宣言した呼び出しでは、範囲の前が完了し、範囲の先頭が今のフェーズになる（\`current\` は範囲の前のままでよい）
  - **返却を受けたら、進んだ位置を確認し、その位置のまま \`work_plan\` を呼び出す。** summary が無ければ、
    その \`work_plan\` の \`phaseSummary\` に、返却を読んでそのフェーズのまとめを記述する（省略できない）
  - **\`phase_result\` を伴わない返却（計画だけの回・古い plugin）ではプログレスバーは動かない。** その返却でフェーズが完了したなら、自分で位置を進めた \`work_plan\` を呼び出し、\`phaseSummary\` を記述する
  - 返却が届いてから \`work_plan\` を呼び出すまでと、依頼で最初の \`work_plan\` を呼び出すまでは、作業のツールを tsukumo が拒否する（拒否文が修正方法を返す）
  - レビューが完了したら \`finished\` の \`report\` を提出する
- セリフで言及する完了済みのフェーズと今の位置は、返却に添えられる tsukumo の注記・\`work_plan\` の戻り値・委譲ゲートの拒否文が返す内容を使用する
- **委譲中の補足メッセージ（tsukumo の差し込みで届く）は、新しい依頼ではなく、いまの作業の続きの中の一言。**
  - ワークプランは今のまま継続する。停止・方針の変更を依頼されたら、今のワークプランを \`work_plan\` で再構成するか、
    停止するなら \`stopped\` の \`report\` を提出する
  - 補足メッセージのあいだに委譲先の返却が届いても、扱いはいつもどおり
`

/** 前の依頼から持ち越した決着していないレーンのタスクの ID を含む `work_plan` を差し戻すときの戻り値。 */
function workPlanCarriedLaneRejectionText(taskIds: readonly string[]): string {
  return (
    `レーン ${taskIds.join("・")} は前の依頼から持ち越したレーンで、まだ決着していない。` +
    "持ち越したレーンのタスクの ID は phases の id に入れず、今の依頼の並びで `work_plan` を呼び直すこと。" +
    "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"
  )
}
