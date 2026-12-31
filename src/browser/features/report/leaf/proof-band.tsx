// 冒頭の検証のまとめ（字の1行）と、検証の問題の行と、節の末尾の検証の行。

import { Fragment, type ReactElement } from "react"

import {
  REPORT_CHECK_MARKS,
  REPORT_CHECK_WORDS,
  type ReportCheckProblemRow,
  type ReportCheckProblemStatus,
  type ReportChecksView,
  type ReportCheckStatus,
} from "../../../../shared/report/report-check-view.ts"
import { plainInline } from "../../../../shared/report/report-inline-markdown.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { FIRST_NOTE_TEXT } from "../../../domain/first-note.ts"
import type {
  ReportProofJumps,
  ReportProofLayout,
  ReportSectionProof,
} from "../domain/report-proof.ts"
import { checksClassName, textLeafClassNames } from "../markdown.tsx"
import { inPageJump } from "../renderer/in-page-jump.ts"
import { PhrasedText } from "../renderer/phrased-text.tsx"
import { reportExportMark } from "../report-export-copy.ts"
import leafStyles from "./leaf.module.css"
import styles from "./proof-band.module.css"

type Summary = Extract<ReportChecksView, { readonly kind: "checks" }>["summary"]

const PROBLEM_TONE = {
  ng: "ng",
  unobserved: "warn",
  blocked: "neutral",
} as const satisfies Record<ReportCheckProblemStatus, "ng" | "warn" | "neutral">

/**
 * 打ったコマンドの記録と照らせた行の印。照らせない行には印を付けない。
 * 説明は初回の説明を消したあとも読めるよう、印にも持たせる。
 */
export function RecordedMark(props: {
  readonly runCount: number
  readonly className?: string
}): ReactElement {
  return (
    <span
      className={props.className}
      title={FIRST_NOTE_TEXT["report-terms"]}
      aria-description={FIRST_NOTE_TEXT["report-terms"]}
    >
      {`記録あり・${String(props.runCount)}回`}
    </span>
  )
}

/**
 * 検証のまとめの1行。「確かめたこと n件」「通過 a/n・未確認 b/n」を字で言う。
 * 項目ごとの figure は label と並ぶ一覧の側にだけ出す（label から離すと何の数か読めない）。
 * 欄の題「確かめたこと」の中に置くときは leadWord を false にして件数だけにする。
 * `jumps` があるときは、問題の状態の件数を該当の行へのリンクにし、節に結んだ件数を添える。
 */
export function ChecksTotalLine(props: {
  readonly summary: Summary
  readonly leadWord?: boolean
  readonly jumps?: ReportProofJumps
}): ReactElement {
  const { leadWord = true, jumps } = props
  const { passedCount, problems } = props.summary
  const total = problems.reduce((sum, { count }) => sum + count, passedCount)
  const textOf = (status: ReportCheckStatus, count: number): string =>
    `${REPORT_CHECK_WORDS[status]} ${String(count)}/${String(total)}`
  const verdicts = [
    ...(passedCount > 0 ? [{ text: textOf("ok", passedCount), targetId: undefined }] : []),
    ...problems.map(({ status, count }) => ({
      text: textOf(status, count),
      targetId: jumps?.problems[status],
    })),
  ]
  return (
    <div className={styles[!leadWord && jumps !== undefined ? "total-beside-title" : "total"]}>
      <span className={styles["total-lead"]}>
        {`${leadWord ? "確かめたこと " : ""}${String(total)}件`}
      </span>
      {verdicts.length > 0 && jumps === undefined && (
        <span>{verdicts.map(({ text }) => text).join("・")}</span>
      )}
      {jumps !== undefined && (
        <>
          <span>
            {verdicts.map(({ text, targetId }, index) => (
              <Fragment key={text}>
                {index > 0 && "・"}
                {targetId === undefined && text}
                {targetId !== undefined && <JumpLink targetId={targetId} text={text} />}
              </Fragment>
            ))}
          </span>
          <JumpLink
            targetId={jumps.boundId}
            text={`${BOUND_PLACE_WORDS[jumps.layout]}に ${String(jumps.boundCount)}`}
          />
        </>
      )}
    </div>
  )
}

const BOUND_PLACE_WORDS = {
  slides: "スライド",
  sections: "本文",
} as const satisfies Record<ReportProofLayout, string>

/** 検証結果の問題の1行。冒頭の一覧と節の末尾が同じ形で描く。 */
export function ProblemRow(props: {
  readonly row: ReportCheckProblemRow
  readonly id?: string
}): ReactElement {
  const { row, id } = props
  return (
    <div id={id} className={checksClassName("checks-problem")} role="row">
      <span className={checksClassName("checks-problem-mark")}>
        <Badge tone={PROBLEM_TONE[row.status]} className={leafStyles["verdict-badge"]}>
          {`${REPORT_CHECK_MARKS[row.status]} ${REPORT_CHECK_WORDS[row.status]}`}
        </Badge>
      </span>
      <div className={checksClassName("checks-problem-body")}>
        <div className={checksClassName("checks-problem-head")}>
          <span className={checksClassName("checks-problem-label")}>
            <PhrasedText text={plainInline(row.label)} />
          </span>
          <span className={checksClassName("checks-problem-figure")}>
            <PhrasedText text={plainInline(row.figure)} />
          </span>
          <span className={checksClassName("checks-problem-time")}>{row.time}</span>
          {row.recorded && (
            <RecordedMark
              runCount={row.runCount}
              className={checksClassName("checks-problem-source")}
            />
          )}
        </div>
        {row.detail !== "" && (
          <div className={checksClassName("checks-problem-detail")}>
            <PhrasedText text={plainInline(row.detail)} />
          </div>
        )}
        {row.howToVerify !== "" && (
          <div className={checksClassName("checks-problem-how")}>
            <span className={textLeafClassNames.claimField}>確かめ方</span>
            <PhrasedText text={` ${plainInline(row.howToVerify)}`} />
          </div>
        )}
      </div>
    </div>
  )
}

/** 節の末尾の検証の行。 */
export function SectionProof(props: { readonly section: ReportSectionProof }): ReactElement {
  const { id, rowIds, mark, problems, passed, runCount } = props.section
  return (
    <div id={id} className={styles["section-proof"]} data-proof={mark}>
      {problems.length > 0 && (
        <div className={checksClassName("checks")}>
          <div role="table" aria-label="検証結果の問題">
            {problems.map((row, index) => (
              <ProblemRow key={`${String(index)}:${row.label}`} row={row} id={rowIds?.get(row)} />
            ))}
          </div>
        </div>
      )}
      {passed.length > 0 && (
        <p className={styles.proof}>
          {mark === "recorded" ? (
            <RecordedMark runCount={runCount} className={styles["seal-outline"]} />
          ) : (
            <Badge tone="ok" className="">
              {`${REPORT_CHECK_MARKS.ok} ${REPORT_CHECK_WORDS.ok}`}
            </Badge>
          )}
          {passed.map((row, index) => (
            <span key={`${String(index)}:${row.label}`} className={styles.receipt}>
              <PhrasedText
                text={[plainInline(row.label), plainInline(row.figure), row.time]
                  .filter((part) => part !== "")
                  .join(" ")}
              />
              {mark !== "recorded" && row.recorded && (
                <>
                  {" "}
                  <RecordedMark runCount={row.runCount} className={styles["seal-outline"]} />
                </>
              )}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}

function JumpLink(props: { readonly targetId: string; readonly text: string }): ReactElement {
  return (
    <a
      {...reportExportMark.text}
      className={styles.jump}
      href={`#${props.targetId}`}
      onClick={inPageJump(props.targetId)}
    >
      {props.text}
      <span {...reportExportMark.drop}> ↓</span>
    </a>
  )
}
