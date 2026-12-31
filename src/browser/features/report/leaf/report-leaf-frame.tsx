// 内容部品を直接描く部品が共通で使う枠（題・番号・欄外注の外枠）。
// 欄（`[data-report-region]`）の直接の子として、旧い Markdown の描画と同じ class の要素を返す。包みの要素は足さない。
// 図表番号と欄外注は組み立てのフェーズが振った値（`LeafValue`）を描くだけで、数えない。

import clsx from "clsx"
import type { ReactElement, ReactNode } from "react"

import { foldInlineMarks } from "../../../../shared/report/inline-mark.ts"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import {
  CaptionedFigure,
  CompareSwap,
  figureClassName,
  InlineCodeText,
  InlineMarkdown,
  leafFrameClassNames,
  ReportFold,
  type SwapSettings,
  useCaptionRow,
} from "../markdown.tsx"
import styles from "./leaf.module.css"

const CAPTION_LABELS = { figure: "図", table: "表" } as const

type ReportLeafFrameProps = {
  /** 内容部品の図表番号と欄外注。 */
  readonly value: Pick<LeafValue, "captionNumber" | "gutterNotes">
  /** 題の字。空なら番号だけを描く。番号の無い内容部品では描かない。 */
  readonly title: string
  /** 本体の幅に題の包みを縮めるか（本体が親の幅を取らない塊）。 */
  readonly fit: boolean
  /** 題の下の行の中央に置く子。題の行が無い部品では描かない。 */
  readonly captionAside?: ReactNode
  /** 本体。 */
  readonly children: ReactNode
}

/**
 * 題つきの外枠（番号のある内容部品）と、欄外注の列を持つ包み（欄外注のある内容部品）。
 * 表は題が本体の上、図は本体の下。どちらも無い内容部品は本体をそのまま返す。
 */
export function ReportLeafFrame(props: ReportLeafFrameProps): ReactElement {
  return <FoldedLeafFrame {...props} fold="" swap={false} />
}

/**
 * 題の包みごと `details` で畳む枠（図の内容部品・表の内容部品。畳みの外に欄外注の列が付く）。
 * `fold` が空なら畳まない。
 * `swap` が設定なら題の包みを、並べる・切り替えの口を持つ `CompareSwap` にする（両側が画像の見比べの部品）。
 */
export function FoldedLeafFrame(
  props: ReportLeafFrameProps & {
    readonly fold: string
    readonly swap: false | SwapSettings
    /** `swap` の見せ方の組と同じ行の左に並べる子。 */
    readonly swapLead?: ReactNode
    /** 本体が注記つきの画像か。広い幅で題を画像の列の下に置く。 */
    readonly annotated?: boolean
  },
): ReactElement {
  const { captionNumber, gutterNotes } = props.value
  const caption =
    captionNumber.kind === "none" ? undefined : (
      <LeafCaption
        label={`${CAPTION_LABELS[captionNumber.kind]}${String(captionNumber.ordinal)}`}
        title={props.title}
        aside={props.captionAside}
      />
    )
  const captionedClassName = clsx(
    leafFrameClassNames.captioned,
    props.fit && leafFrameClassNames.captionedFit,
    captionNumber.kind === "table" && leafFrameClassNames.captionedTable,
    props.annotated === true && leafFrameClassNames.captionedNotes,
    props.swap !== false && figureClassName("compare-swap"),
  )
  const captioned = (
    <LeafFold fold={props.fold} empty={false}>
      {captionNumber.kind === "none" ? (
        props.children
      ) : (
        <CaptionedBox className={captionedClassName} swap={props.swap} swapLead={props.swapLead}>
          {captionNumber.kind === "table" && caption}
          {props.children}
          {captionNumber.kind === "figure" && caption}
        </CaptionedBox>
      )}
    </LeafFold>
  )
  if (gutterNotes.length === 0) {
    return captioned
  }
  return (
    <div className={leafFrameClassNames.withGutter}>
      {captioned}
      <div className={leafFrameClassNames.gutter}>
        {gutterNotes.map((note, index) => (
          <aside key={`${String(index)}:${note.text}`} className={leafFrameClassNames.gutterNote}>
            <p>
              {note.label !== "" && (
                <span className={leafFrameClassNames.gutterNoteLabel}>{note.label}</span>
              )}
              <InlineMarkdown text={note.text} />
            </p>
          </aside>
        ))}
      </div>
    </div>
  )
}

/**
 * `fold` が空でなければ本体を畳み（{@link ReportFold}）に入れる。本体が空なら畳まない。
 * 見出しの字は `{{…}}` の印を素の字に畳んだもの。
 */
export function LeafFold(props: {
  readonly fold: string
  readonly empty: boolean
  readonly children: ReactNode
}): ReactElement {
  if (props.fold.trim() === "" || props.empty) {
    return <>{props.children}</>
  }
  return (
    <ReportFold
      trigger={foldInlineMarks(props.fold).replace(/\s+/g, " ").trim()}
      defaultOpen={false}
    >
      {props.children}
    </ReportFold>
  )
}

function CaptionedBox(props: {
  readonly className: string
  readonly swap: false | SwapSettings
  readonly swapLead?: ReactNode
  readonly children: ReactNode
}): ReactElement {
  return props.swap !== false ? (
    <CompareSwap className={props.className} settings={props.swap} lead={props.swapLead}>
      {props.children}
    </CompareSwap>
  ) : (
    <CaptionedFigure className={props.className}>{props.children}</CaptionedFigure>
  )
}

/** 題の行。下の行に置く子（`aside`）があるときは、子の字を図の名前に混ぜないよう題の字の span に id を振る。 */
function LeafCaption(props: {
  readonly label: string
  readonly title: string
  readonly aside?: ReactNode
}): ReactElement {
  const captionRow = useCaptionRow()
  const heading = (
    <>
      <span className={leafFrameClassNames.captionNumber}>{props.label}</span>
      {props.title !== "" && (
        <>
          {" "}
          <span className={leafFrameClassNames.captionText}>
            <InlineCodeText text={props.title} />
          </span>
        </>
      )}
    </>
  )
  if (props.aside === undefined) {
    return (
      <div {...captionRow} className={leafFrameClassNames.caption}>
        {heading}
      </div>
    )
  }
  return (
    <div className={clsx(leafFrameClassNames.caption, styles["caption-with-aside"])}>
      <span {...captionRow}>{heading}</span>
      {props.aside}
    </div>
  )
}
