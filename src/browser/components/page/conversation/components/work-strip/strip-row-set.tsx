// 進み具合のプログレスバーの上段と下段と、それぞれの右の数。
// レーンの無い依頼は上段が見出し・下段が一文、レーンのある依頼は上段がレーンのタブ・下段が見出しと一文。
// 狭い頭（`sheet`）は右の数の列を持たず、位置と経過を下段に並べる。

import { type ReactElement, useId } from "react"

import { remainingEstimateTextOf } from "../../../../../../shared/session/remaining-estimate.ts"
import type { WorkStripMark } from "../../../../../../shared/session/work-strip-mark.ts"
import type { WorkStripResult } from "../../../../../../shared/session/work-strip-status.ts"
import { CheckIcon, CloseIcon } from "../../../../ui/icon/icon.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { StripFace } from "./domain/strip-face.ts"
import type { WorkStripNow } from "./hooks/use-work-strip-now.ts"
import type { WorkStripLanePick } from "./hooks/use-work-strip.ts"
import { laneTabIdOf, LaneTabList } from "./lane-tab-list.tsx"
import { NowStatement } from "./now-statement.tsx"
import styles from "./work-strip.module.css"

export function StripRowSet(props: {
  readonly face: StripFace
  readonly result: WorkStripResult
  readonly lanePick: WorkStripLanePick
  readonly now: WorkStripNow
  /** 列を畳んでいるあいだの「いま: <節>」。出さないときは空。 */
  readonly readingLabel: string
  readonly opener: "popover" | "sheet"
}): ReactElement {
  const { face, result, lanePick, opener } = props
  const sheet = opener === "sheet"
  const lanes = lanePick.kind === "lanes"
  const inProgress = result === "working" || result === "background"
  const mark = <StateMark result={result} mark={face.headline.mark} />
  const head = <Headline headline={face.headline} />
  const position = face.position !== "" && (
    <span className={styles["work-strip-position"]}>{face.position}</span>
  )
  const elapsed = face.elapsed !== "" && <Elapsed text={face.elapsed} />
  const panelId = useId()
  const selectedTab =
    face.tabs.kind === "lanes" ? face.tabs.tabs.find((tab) => tab.selected) : undefined

  return (
    <>
      <div className={styles["work-strip-upper"]}>
        {face.tabs.kind === "lanes" && lanePick.kind === "lanes" && (
          <LaneTabList
            face={face.tabs}
            pick={lanePick}
            panelId={panelId}
            presentation={sheet ? "bottom-sheet" : "popover"}
          />
        )}
        {!lanes && !sheet && mark}
        {!lanes && head}
      </div>
      <div
        className={styles["work-strip-lower"]}
        {...(selectedTab === undefined
          ? {}
          : {
              role: "tabpanel",
              id: panelId,
              "aria-labelledby": laneTabIdOf(panelId, selectedTab.taskId),
            })}
      >
        {(lanes || sheet) && (
          // 段は折り返すので、印と見出しは1つにまとめて見出しだけが次の行へ送られないようにする。
          <span className={styles["work-strip-lead"]}>
            {(sheet ? !lanes || !inProgress : !inProgress) && mark}
            {lanes && head}
          </span>
        )}
        <Following face={face} now={props.now} ruled={lanes} />
        {props.readingLabel !== "" && <Reading label={props.readingLabel} />}
        {sheet && position}
        {sheet && elapsed}
      </div>
      {!sheet && (
        <>
          <div className={styles["work-strip-upper-numbers"]}>
            {position}
            {face.estimate.kind === "shown" && (
              <Text
                element="span"
                size="label"
                tone="ink-quiet"
                weight="inherit"
                className={styles["work-strip-eta"]}
              >
                {remainingEstimateTextOf(face.estimate)}
              </Text>
            )}
          </div>
          <div className={styles["work-strip-lower-numbers"]}>{elapsed}</div>
        </>
      )}
    </>
  )
}

/** 見出し。狭い幅では短い語に替える（`shortText` が違うときだけ両方を持つ）。 */
function Headline(props: { readonly headline: StripFace["headline"] }): ReactElement {
  const { text, shortText, tone } = props.headline
  return (
    <Text
      element="span"
      size="secondary"
      tone={tone === "warn" ? "state-warn" : "ink"}
      weight="bold"
      className={styles["work-strip-head"]}
    >
      <span className={styles["work-strip-phone-text"]}>
        {shortText === text ? (
          text
        ) : (
          <>
            <span className={styles["work-strip-word-long"]}>{text}</span>
            <span className={styles["work-strip-word-short"]}>{shortText}</span>
          </>
        )}
      </span>
    </Text>
  )
}

/** 見出しに続く語。`ruled` は区切り線を前に置き、語と一緒に折り返す。 */
function Following(props: {
  readonly face: StripFace
  readonly now: WorkStripNow
  readonly ruled: boolean
}): ReactElement | undefined {
  const { detail } = props.face
  if (detail.kind === "none") {
    return undefined
  }
  return (
    <span className={styles["work-strip-follow"]}>
      {props.ruled && <span aria-hidden="true" className={styles["work-strip-rule"]} />}
      {detail.kind === "now" && props.now.kind === "shown" && <NowStatement now={props.now} />}
      {detail.kind === "word" && (
        <Text
          element="span"
          size="secondary"
          tone={detail.tone === "ng" ? "state-ng" : "ink-quiet"}
          weight="inherit"
          className={styles["work-strip-statement"]}
        >
          {detail.text}
        </Text>
      )}
    </span>
  )
}

function Reading(props: { readonly label: string }): ReactElement {
  return (
    <Text
      element="span"
      size="secondary"
      tone="ink-quiet"
      weight="inherit"
      className={styles["work-strip-reading"]}
    >
      {props.label}
    </Text>
  )
}

function Elapsed(props: { readonly text: string }): ReactElement {
  return (
    <Text
      element="span"
      size="label"
      tone="ink-quiet"
      weight="inherit"
      className={styles["work-strip-elapsed"]}
    >
      <span className={styles["work-strip-phone-text"]}>{props.text}</span>
    </Text>
  )
}

/**
 * 状態の印。見出しの左端が状態で動かないよう、印は点・四角・✕・チェックのどれも同じ 16px の箱に収める。
 * 状態は見出しが字で言うので、印は読み上げない。
 */
function StateMark(props: {
  readonly result: WorkStripResult
  readonly mark: WorkStripMark
}): ReactElement {
  return (
    <span
      className={styles["work-strip-mark-box"]}
      data-result={props.result}
      data-mark={props.mark}
      aria-hidden="true"
    >
      {props.mark === "dot" && <span className={styles["work-strip-dot"]} />}
      {props.mark === "square" && <span className={styles["work-strip-square"]} />}
      {props.mark === "cross" && <CloseIcon />}
      {props.mark === "check" && <CheckIcon />}
    </span>
  )
}
