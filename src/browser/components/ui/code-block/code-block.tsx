// コードの段（行番号・言語名・コピーのボタン付き）を描く部品。中身は Astryx の `CodeBlock`。
// 既定は折り返さず、長い行は横にスクロールする（`isWrapped` で折り返す）。
// diff の塊の中を選んで写すと、Astryx が選べなくした +・- の印を元の行から戻して写す。
// 行の説明（`lineLabels`）は、Astryx に行ごとの差し込み口が無いので、描いたあとの行（`data-line`）に属性で書く。

import { CodeBlock as AstryxCodeBlock } from "@astryxdesign/core/CodeBlock"
import clsx from "clsx"
import { useRef, type ClipboardEvent, type ReactElement, type ReactNode } from "react"

import { useBeforePaintSync } from "../../../hooks/use-before-paint-sync.ts"
import styles from "./code-block.module.css"
import { CodeLineActions, type CodeLineAction } from "./code-line-action.tsx"

/** 行の上に出す説明。`line` は行番号の列に出る数。 */
export type CodeLineLabel = {
  readonly line: number
  readonly text: string
}

export type CodeBlockProps = {
  readonly code: string
  readonly language?: string
  /** 頭の帯の左に出す字（ファイルのパスなど）。 */
  readonly title?: string
  /** 1 行目がファイルの何行目か。行番号と `highlightLines` はこの数から数える。 */
  readonly startLineNumber?: number
  /** 地を塗る行。`startLineNumber` から数えた行番号で渡す。 */
  readonly highlightLines?: readonly number[]
  /** 行の上に出す説明。行番号を出すときだけ効き、同じ行の説明は1つにまとめる。 */
  readonly lineLabels?: readonly CodeLineLabel[]
  /** 行の右端に置く操作。行番号を出すときだけ渡す。 */
  readonly lineActions?: readonly CodeLineAction[]
  /** 頭の帯と行番号を出さず、コードと操作を1行に並べるか。言語名は読み上げの名前に残す。`title` とは併せない。 */
  readonly isCompact?: boolean
  /** `+`・`-` で始まる行を足した行・消した行として描くか。 */
  readonly isDiff?: boolean
  /** 既定のコピーのボタンを出すか。写す字を替えたいときは `false` にして `endContent` に置く。 */
  readonly hasCopyButton?: boolean
  /** 頭の帯のコピーのボタンの手前に置く操作。 */
  readonly endContent?: ReactNode
  /** 長い行を折り返して、横にスクロールさせない。既定は折り返さない。 */
  readonly isWrapped?: boolean
  /** 行番号を出すか。既定は出す。 */
  readonly hasLineNumbers?: boolean
}

export function CodeBlock(props: CodeBlockProps): ReactElement {
  const ref = useRef<HTMLPreElement>(null)
  useLineLabels(ref, props.lineLabels)
  const isCompact = props.isCompact ?? false
  const lineActions = props.lineActions ?? []
  const hasLineActions = lineActions.length > 0

  return (
    <>
      <AstryxCodeBlock
        ref={ref}
        role={isCompact ? "group" : undefined}
        aria-label={isCompact ? codeName(props) : undefined}
        code={props.code}
        language={props.language}
        title={props.title}
        startLineNumber={props.startLineNumber}
        highlightLines={props.highlightLines === undefined ? undefined : [...props.highlightLines]}
        isDiff={props.isDiff}
        endContent={props.endContent}
        width="100%"
        isWrapped={props.isWrapped ?? false}
        hasLineNumbers={!isCompact && (props.hasLineNumbers ?? true)}
        hasLanguageLabel={!isCompact}
        hasCopyButton={props.hasCopyButton ?? true}
        className={clsx(styles["code-block"], hasLineActions && styles["has-line-action"])}
        // Astryx の onCopy はコピーのボタンを押したあとの口で、選択を写す DOM の copy は届かない。
        onCopyCapture={
          props.isDiff === true
            ? (event) => {
                copyDiffSelection(event, props.code)
              }
            : undefined
        }
      />
      {hasLineActions && (
        <CodeLineActions
          key={`${String(props.startLineNumber ?? 1)}\n${props.code}`}
          block={ref}
          actions={lineActions}
        />
      )}
    </>
  )
}

function codeName(props: CodeBlockProps): string {
  const language = props.isDiff === true ? "diff" : props.language
  return language === undefined ? "コード" : `${language} のコード`
}

function useLineLabels(
  block: { readonly current: HTMLElement | null },
  labels?: readonly CodeLineLabel[],
): void {
  useBeforePaintSync(() => {
    const element = block.current
    if (element === null || labels === undefined) {
      return undefined
    }
    const rows = [...element.querySelectorAll("[data-line]")].flatMap((row) => {
      const texts = labels
        .filter((label) => String(label.line) === row.getAttribute("data-line"))
        .map((label) => label.text)
      return texts.length === 0 ? [] : [{ row, text: texts.join(" / ") }]
    })
    rows.forEach(({ row, text }) => {
      row.setAttribute("data-line-label", text)
    })
    return () => {
      rows.forEach(({ row }) => {
        row.removeAttribute("data-line-label")
      })
    }
  }, [block, labels])
}

/** Astryx が中身の無い行に置く字。 */
const EMPTY_LINE_PLACEHOLDER = String.fromCodePoint(0x200b)

function copyDiffSelection(event: ClipboardEvent<HTMLPreElement>, code: string): void {
  const pre = event.currentTarget
  const selection = pre.ownerDocument.getSelection()
  if (selection === null || selection.rangeCount !== 1) {
    return
  }
  const range = selection.getRangeAt(0)
  if (range.collapsed || !pre.contains(range.startContainer) || !pre.contains(range.endContainer)) {
    return
  }
  const lines = sourceLines(code)
  const picked = [...pre.querySelectorAll("[data-line]")].flatMap((row, index) => {
    const line = lines[index]
    const text = line === undefined ? undefined : selectedRowText(row, line, range)
    return text === undefined ? [] : [text]
  })
  if (picked.length === 0) {
    return
  }
  event.clipboardData.setData("text/plain", picked.join("\n"))
  event.preventDefault()
}

/** Astryx と同じく、末尾の改行が作る空の行は行に数えない。 */
function sourceLines(code: string): readonly string[] {
  const lines = code.split("\n")
  return lines.length > 1 && lines.at(-1) === "" ? lines.slice(0, -1) : lines
}

/**
 * 行のうち選ばれた字。行の頭から選んでいれば、元の行から中身を除いた頭（+・-・空白）を付ける。
 * 印の span の字は空の印を空白で描くので、頭は元の行から取る。
 */
function selectedRowText(row: Element, line: string, range: Range): string | undefined {
  const content = row.querySelector(":scope > [data-diff-marker] + span")
  if (content === null || !range.intersectsNode(content)) {
    return undefined
  }
  const text = shownText(content.textContent ?? "")
  const start = offsetInContent(content, text.length, range.startContainer, range.startOffset)
  const end = offsetInContent(content, text.length, range.endContainer, range.endOffset)
  if (text !== "" && start >= end) {
    return undefined
  }
  const head = start === 0 ? line.slice(0, line.length - text.length) : ""
  return head + text.slice(start, end)
}

/** 選択の端が行の中身の何字目にあたるか。中身より前なら 0、後ろなら中身の字数。 */
function offsetInContent(
  content: Element,
  length: number,
  container: Node,
  offset: number,
): number {
  const before = content.ownerDocument.createRange()
  before.selectNodeContents(content)
  const side = before.comparePoint(container, offset)
  if (side !== 0) {
    return side < 0 ? 0 : length
  }
  before.setEnd(container, offset)
  return Math.min(shownText(before.toString()).length, length)
}

function shownText(text: string): string {
  return text === EMPTY_LINE_PLACEHOLDER ? "" : text
}
