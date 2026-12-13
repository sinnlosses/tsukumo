// `report` の手続きの差し戻し（送り直し・新しい事実・ワークプラン・`ng` のある `finished`・背景のシェル）の名前と、差し戻すときの戻り値の文面。
// 文面は固定で、モデルが書いた本文も画面の状態（描けたか・どこに出たか）も写さない。判定の順は `ReportReview.judge` が持つ。

import type { BackgroundTask } from "../../../../shared/session-driver/background-task.ts"

/** 差し戻しの戻り値に足す、呼び直し方（`components` は全部、`Report` の欄は省けば引き継ぐ）の1文。 */
export const REPORT_CHANGED_FIELDS_ONLY_TEXT =
  "呼び直すときは `components` を全部渡す（`Report` の欄は、省略すればこの呼び出しの値を引き継ぐ）。"

export const REPORT_PROCEDURE_REJECTIONS = [
  "resend",
  "nothing-new",
  "unanswered-work-plan",
  "missing-work-plan-closing",
  "unfinished-phases",
  "finished-but-stopped",
  "lane-running",
  "finished-with-stopped-lane",
  "finished-with-ng",
  "background-running",
  "unrun-check-command",
] as const satisfies readonly string[]

export type ProcedureRejection = (typeof REPORT_PROCEDURE_REJECTIONS)[number]

/** 送り直しを差し戻すときの戻り値。 */
export const REPORT_RESEND_REJECTION_TEXT =
  "この `report` は、このターンですでに受け取った `report` と同じ引数になっている。" +
  "同じ引数で再送せず、そのあとに `report` の外に書いた本文の中身を `report` に入れて呼び直すこと。" +
  REPORT_CHANGED_FIELDS_ONLY_TEXT

/** 新しい事実の無い `report` を差し戻すときの戻り値。 */
export const REPORT_NOTHING_NEW_REJECTION_TEXT =
  "直前の `report` のあと、新しい依頼もツールの結果もバックグラウンドタスクの完了も届いていないので、" +
  "この `report` は画面に出していない。伝える新しい事実が無いターンは、`report` を" +
  "呼ばず、何も書かずに終了してよい。言い回しを変更して同じ中身の `report` を再送しないこと。" +
  "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"

/** 同じターンで差し戻した `work_plan` にまだ応えていない `report` を差し戻すときの戻り値。 */
export const REPORT_UNANSWERED_WORK_PLAN_REJECTION_TEXT =
  "このターンで差し戻された `work_plan` に、まだ応えていない。" +
  "差し戻しの修正方法に従って `work_plan` を呼び直し、受け付けられてから `report` を呼ぶこと。" +
  REPORT_CHANGED_FIELDS_ONLY_TEXT +
  "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"

/** 同じ依頼にワークプランがあるのに `workPlanClosing` の無い `report` を差し戻すときの戻り値。 */
export const REPORT_MISSING_WORK_PLAN_CLOSING_REJECTION_TEXT =
  "この依頼では `work_plan` でワークプランを提出しているので、`report` の workPlanClosing にフェーズの閉じ方を入れる。" +
  "全部終えたなら `finished`、途中で停止したなら `stopped` を入れて呼び直すこと。" +
  REPORT_CHANGED_FIELDS_ONLY_TEXT +
  "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"

/** `workPlanClosing` が `finished` なのにフェーズが2つ以上残っている `report` を差し戻すときの戻り値。 */
export const REPORT_UNFINISHED_PHASES_REJECTION_TEXT =
  "workPlanClosing が `finished` なのに、ワークプランに未完了のフェーズが2つ以上残っている。" +
  "`finished` で tsukumo が閉じるのは最後のフェーズだけなので、同じ応答の中で `report` より先に `work_plan` で1つずつ進め、" +
  "最後のフェーズに来てから `finished` で呼び直す。途中で停止したなら `stopped` にする。" +
  REPORT_CHANGED_FIELDS_ONLY_TEXT +
  "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"

/** `task.outcome` が `finished` なのに `workPlanClosing` が `stopped` でフェーズの残った `report` を差し戻すときの戻り値。 */
export const REPORT_FINISHED_BUT_STOPPED_REJECTION_TEXT =
  "`task.outcome` が `finished` なのに、workPlanClosing が `stopped` でワークプランに未完了のフェーズが残っている。" +
  "全部終えたなら最後のフェーズまで進めて `finished` にし、途中で停止したなら outcome を `stopped` か `awaiting-answer` にして呼び直すこと。" +
  REPORT_CHANGED_FIELDS_ONLY_TEXT +
  "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"

/** 走っているレーンがあるあいだの `report` を差し戻すときの戻り値。走っているレーンのタスクの ID を添える。 */
export function reportLaneRunningRejectionText(taskIds: readonly string[]): string {
  return (
    `レーン ${taskIds.join("・")} のワークフロースクリプトがまだ走っている。` +
    "完了の知らせが届くまで `report` を呼ばず、知らせの届いたターンで `work_plan` を進めてから呼び直すこと。" +
    "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"
  )
}

/** `workPlanClosing` が `finished` なのに停止したレーンがある `report` を差し戻すときの戻り値。停止したレーンのタスクの ID を添える。 */
export function reportFinishedWithStoppedLaneRejectionText(taskIds: readonly string[]): string {
  return (
    `workPlanClosing が \`finished\` なのに、レーン ${taskIds.join("・")} は最後のフェーズの手前で停止している。` +
    "1つでも停止したレーンがあるなら、workPlanClosing を `stopped` にして呼び直すこと。" +
    REPORT_CHANGED_FIELDS_ONLY_TEXT +
    "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"
  )
}

/** `task.outcome` が `finished` なのに `checks` に `ng` の行がある `report` を差し戻すときの戻り値。`checks` の中身も写さない。 */
export const REPORT_FINISHED_WITH_NG_REJECTION_TEXT =
  "`task.outcome` が `finished` なのに、`checks` に `ng` の行がある。" +
  "計測値の目標未達が作業の完了条件でないなら、`ng` にせず `keyFigures` の `target` で示して `finished` で呼び直すこと。" +
  "失敗した確認を修正して `ok` にしてから `finished` で呼び直すか、修正できないなら outcome を `stopped` か `awaiting-answer` にして呼び直すこと。" +
  REPORT_CHANGED_FIELDS_ONLY_TEXT +
  "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"

/** `checks` の `ok` の行の `command` が、このターンに打った Bash に無い `report` を差し戻すときの戻り値。 */
export const REPORT_UNRUN_CHECK_COMMAND_REJECTION_TEXT =
  "`checks` の `ok` の行の `command` に、このターンに実行していないコマンドがある。" +
  "実行したコマンドを入力した文字列のまま書くか、コマンドでない確認なら `command` を空文字にして呼び直すこと。" +
  REPORT_CHANGED_FIELDS_ONLY_TEXT +
  "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"

/** 背景のシェルが残っている `report` を差し戻すときの戻り値。残りのシェルの ID と `description` だけを載せる。 */
export function reportBackgroundRunningRejectionText(shells: readonly BackgroundTask[]): string {
  const listing = shells
    .map(
      (task) =>
        `\`${task.taskId}\`（${task.description === "" ? "背景のコマンド" : task.description}）`,
    )
    .join("、")
  return (
    `背景で動いているコマンドが残っている: ${listing}。` +
    "`TaskStop` で停止するか、待つなら待つと決定してから `report` を呼び直すこと。" +
    REPORT_CHANGED_FIELDS_ONLY_TEXT +
    "この差し戻しは利用者には見えないので、セリフでもレポートでも触れない。"
  )
}
