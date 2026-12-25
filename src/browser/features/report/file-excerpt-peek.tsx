// 押せるパスの下（下に収まらなければ上下の空きの広いほう）に浮かせる、ファイルの中身（全文・抜き書き・案内）。
// 照らし合わせ用で、押せる要素を持たない。ビューポートの座標で置き、差し込み先は `anchor.layer`。
// 外枠はパスの箱に接して置き、外枠の上下の透明な余白をパスと浮きのあいだを渡る橋にする。

import clsx from "clsx"
import { useRef, type ReactElement, type RefObject } from "react"
import { createPortal } from "react-dom"

import {
  type FileExcerptLine,
  MAX_WHOLE_FILE_LINES,
} from "../../../shared/repository/file-excerpt.ts"
import { Surface } from "../../components/ui/surface/surface.tsx"
import { useBeforePaintSync } from "../../hooks/use-before-paint-sync.ts"
import { mergeRefs } from "../../utils/merge-ref.ts"
import type { LineRange, PointedLines } from "./domain/pointed-line-range.ts"
import type { PeekAnchor, ShownFileExcerpt } from "./hooks/use-file-excerpt-peek.ts"
import styles from "./repository-link.module.css"

/** ビューポートの端から空ける幅（px）。 */
const WINDOW_MARGIN_PX = 8

type FileExcerptPeekProps = {
  /** 浮きの id。押せるパスの `aria-describedby` は {@link peekDescriptionIds} で作る。 */
  readonly id: string
  readonly path: string
  readonly pointed: PointedLines
  readonly excerpt: ShownFileExcerpt
  readonly anchor: PeekAnchor
  readonly peekRef: RefObject<HTMLDivElement | null>
  /** 浮きからポインタかフォーカスが `next` へ移ったとき。 */
  readonly onLeave: (next: EventTarget | null) => void
}

export function FileExcerptPeek(props: FileExcerptPeekProps): ReactElement {
  const { pointed, excerpt } = props
  const codeRef = useRef<HTMLPreElement>(null)
  const lines = linesOf(excerpt)
  const note = noteOf(excerpt, pointed)

  // 出した1回だけ送る。描き直すたびに送ると、読んでいる位置が戻る。
  useBeforePaintSync(() => {
    scrollToPointed(codeRef.current)
  }, [])

  return createPortal(
    <div
      id={props.id}
      role="tooltip"
      // 中の押下でフォーカスを浮きへ移し、パスの blur の行き先を浮きにする。
      tabIndex={-1}
      className={styles["file-excerpt-peek"]}
      ref={mergeRefs(props.peekRef, (node: HTMLDivElement | null) => {
        placeNearAnchor(node, props.anchor)
      })}
      onPointerLeave={(event) => {
        props.onLeave(event.relatedTarget)
      }}
      onBlur={(event) => {
        props.onLeave(event.relatedTarget)
      }}
    >
      <Surface
        tone="surface"
        space="none"
        radius="md"
        shadow="none"
        className={styles["peek-face"]}
      >
        <div id={headIdOf(props.id)} className={styles["peek-head"]}>
          {headOf(props.path, excerpt, pointed)}
        </div>
        {lines.length > 0 && (
          <pre
            ref={codeRef}
            className={styles["peek-code"]}
            style={{ "--peek-number-digits": numberDigitsOf(lines) }}
          >
            {lines.map((line) => (
              <PeekLine key={line.number} line={line} pointed={pointed} />
            ))}
          </pre>
        )}
        {note !== undefined && (
          <p id={noteIdOf(props.id)} className={styles["peek-note"]}>
            {note}
          </p>
        )}
      </Surface>
    </div>,
    props.anchor.layer,
  )
}

/** 押せるパスの `aria-describedby`。頭の行と、あれば案内の行だけを指す（全文は説明として読ませない）。 */
export function peekDescriptionIds(
  id: string,
  excerpt: ShownFileExcerpt,
  pointed: PointedLines,
): string {
  return noteOf(excerpt, pointed) === undefined ? headIdOf(id) : `${headIdOf(id)} ${noteIdOf(id)}`
}

type PeekLineProps = {
  readonly line: FileExcerptLine
  readonly pointed: PointedLines
}

function PeekLine(props: PeekLineProps): ReactElement {
  const { line, pointed } = props
  const isPointed =
    pointed.kind === "lines" && line.number >= pointed.startLine && line.number <= pointed.endLine
  return (
    <span
      className={clsx(styles["peek-line"], isPointed && styles["peek-line-pointed"])}
      data-pointed={isPointed}
    >
      <span className={styles["peek-number"]} data-line-number="">
        {line.number}
      </span>
      <span className={styles["peek-text"]} data-line-text="">
        {line.text}
        {line.truncated && "…"}
      </span>
      {pointed.kind === "lines" && line.number === pointed.startLine && (
        <span className={styles["peek-mark"]} data-line-mark="">
          ← {lineRangeLabel(pointed)}
        </span>
      )}
    </span>
  )
}

function headIdOf(id: string): string {
  return `${id}-head`
}

function noteIdOf(id: string): string {
  return `${id}-note`
}

function linesOf(excerpt: ShownFileExcerpt): readonly FileExcerptLine[] {
  return excerpt.kind === "whole-file" || excerpt.kind === "excerpt" ? excerpt.lines : []
}

function numberDigitsOf(lines: readonly FileExcerptLine[]): string {
  return String(String(lines.at(-1)?.number ?? 0).length)
}

function lineCountOf(excerpt: ShownFileExcerpt): number | undefined {
  switch (excerpt.kind) {
    case "whole-file":
      return excerpt.lines.length
    case "excerpt":
    case "too-many-lines":
    case "out-of-range":
      return excerpt.lineCount
    case "unavailable":
      return undefined
  }
}

function headOf(path: string, excerpt: ShownFileExcerpt, pointed: PointedLines): string {
  const lineCount = lineCountOf(excerpt)
  const total = lineCount === undefined ? undefined : `全 ${lineCount.toLocaleString("en-US")} 行`
  if (pointed.kind === "none") {
    return total === undefined ? path : `${path} · ${total}`
  }
  const position = lineRangeLabel(pointed)
  return total === undefined ? `${path} · ${position}` : `${path} · ${position}（${total}）`
}

function lineRangeLabel(lines: LineRange): string {
  return lines.startLine === lines.endLine
    ? `${String(lines.startLine)} 行`
    : `${String(lines.startLine)}〜${String(lines.endLine)} 行`
}

function noteOf(excerpt: ShownFileExcerpt, pointed: PointedLines): string | undefined {
  const limit = `${MAX_WHOLE_FILE_LINES.toLocaleString("en-US")} 行`
  switch (excerpt.kind) {
    case "whole-file":
      return undefined
    case "excerpt":
      return `${limit}を超えるので前後だけ出す。全体は押すとエディタで開く`
    case "too-many-lines":
      return `${limit}を超えるので中身は出さない。押すとエディタで開く`
    case "out-of-range":
      return pointed.kind === "lines"
        ? `${String(pointed.startLine)} 行目はいまのファイルに無い`
        : undefined
    case "unavailable":
      return excerpt.reason === "too-large"
        ? "大きいファイルなので抜き書きを出さない"
        : "テキストでないので抜き書きを出さない"
  }
}

function scrollToPointed(code: HTMLPreElement | null): void {
  if (code === null) {
    return
  }
  const row = code.querySelector('[data-pointed="true"]')
  if (row === null) {
    return
  }
  code.scrollTop =
    row.getBoundingClientRect().top - code.getBoundingClientRect().top - code.clientHeight / 3
}

/**
 * パスのどの行の箱にも重ねずに置く（重ねると、パスを押しても浮きが受けて開かない）。
 * 最後の行の下に収まれば下へ、収まらなければ上下の空きの広いほうへ置き、高さをその空きに収める。
 * 左右はビューポートの端からはみ出さない。
 */
function placeNearAnchor(node: HTMLDivElement | null, anchor: PeekAnchor): void {
  if (node === null) {
    return
  }
  const roomBelow = window.innerHeight - WINDOW_MARGIN_PX - anchor.lastLine.bottom
  const roomAbove = anchor.firstLine.top - WINDOW_MARGIN_PX
  // 前の回に収めた高さを外してから、中身の高さを測る。
  node.style.maxHeight = ""
  const contentHeight = node.getBoundingClientRect().height
  const below = contentHeight <= roomBelow || roomBelow >= roomAbove
  const height = Math.min(contentHeight, below ? roomBelow : roomAbove)
  const left = Math.max(
    WINDOW_MARGIN_PX,
    Math.min(
      below ? anchor.lastLine.left : anchor.firstLine.left,
      window.innerWidth - node.offsetWidth - WINDOW_MARGIN_PX,
    ),
  )
  node.style.maxHeight = `${String(height)}px`
  node.style.left = `${String(left)}px`
  node.style.top = `${String(below ? anchor.lastLine.bottom : anchor.firstLine.top - height)}px`
}
