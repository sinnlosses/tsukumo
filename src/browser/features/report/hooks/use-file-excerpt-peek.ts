// 押せるパスに重ねるかフォーカスして待ったときに出す、ファイルの中身の浮きの開閉。
// 待ち終えてから中身を読みに行き、届いた時点でまだ待っていたら出す。
// 浮きの上には乗れて、パスと浮きのどちらからも外へ出る・フォーカスが外れる・Esc・外での押下・ページのスクロールで閉じる。

import { useRef, useState, type RefObject } from "react"

import type { FileExcerpt, FileExcerptRequest } from "../../../../shared/repository/file-excerpt.ts"
import { useDismissSignal } from "../../../hooks/use-dismiss-signal.ts"
import { useEventListener } from "../../../hooks/use-event-listener.ts"
import { useUnmountEffect } from "../../../hooks/use-mount-effect.ts"
import type { PointedLines } from "../domain/pointed-line-range.ts"

/** 重ねて（フォーカスして）から浮きを出すまでの待ち。 */
const FILE_EXCERPT_PEEK_DELAY_MS = 500

/**
 * 押せるパスの箱の端（ビューポートの座標）。浮きは最後の行の下か、最初の行の上に置く。
 * 折り返したパスは、最初の行と最後の行で左端が違う。
 */
export type PeekAnchor = {
  /**
   * 浮きを差し込む要素。モーダルの中のパスは、そのダイアログ（外に置くと top layer の下に隠れて触れない）。
   * ほかは `document.body`。
   */
  readonly layer: HTMLElement
  readonly firstLine: { readonly left: number; readonly top: number }
  readonly lastLine: { readonly left: number; readonly bottom: number }
}

type FileExcerptPeekState =
  | { readonly kind: "closed" }
  | {
      readonly kind: "shown"
      readonly pointed: PointedLines
      readonly excerpt: ShownFileExcerpt
      readonly anchor: PeekAnchor
    }

/** 浮きに出す中身。管理下でない・読めなかったときは浮きを出さない。 */
export type ShownFileExcerpt =
  | Exclude<FileExcerpt, { kind: "unavailable" }>
  | { readonly kind: "unavailable"; readonly reason: "too-large" | "binary" }

export type FileExcerptPeek = {
  readonly state: FileExcerptPeekState
  readonly anchorRef: RefObject<HTMLSpanElement | null>
  readonly peekRef: RefObject<HTMLDivElement | null>
  /** 重なったとき。touch では待たない。出ている間は何もしない。 */
  readonly onPointerEnter: (pointerType: string) => void
  /**
   * フォーカスが入ったとき。キーボードで入ったときだけ待つ。出ている間は何もしない。
   * どの入力で入ったかの判定はブラウザの `:focus-visible` に任せる（マウス・touch で押して入ったフォーカスは当たらない）。
   */
  readonly onFocus: (target: Element) => void
  /**
   * パスか浮きから、ポインタかフォーカスが `next` へ移ったとき（`pointerleave`・`blur` の `relatedTarget`）。
   * 行き先がパスか浮きの中でなければ、待ちをやめ、出ていれば閉じる。
   */
  readonly onLeave: (next: EventTarget | null) => void
}

const CLOSED = { kind: "closed" } as const satisfies FileExcerptPeekState

export function useFileExcerptPeek(
  pointed: PointedLines,
  path: string,
  readExcerpt: (request: FileExcerptRequest) => Promise<FileExcerpt>,
): FileExcerptPeek {
  const [state, setState] = useState<FileExcerptPeekState>(CLOSED)
  const anchorRef = useRef<HTMLSpanElement>(null)
  const peekRef = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // 待ちを始め直す・やめるたびに進める。古い待ちの応答はこれで捨てる。
  const generation = useRef(0)

  function dismiss(): void {
    clearTimeout(timer.current)
    timer.current = undefined
    generation.current += 1
    setState((current) => (current.kind === "closed" ? current : CLOSED))
  }

  function isInsidePeekOrAnchor(node: EventTarget | null): boolean {
    return (
      node instanceof Node &&
      [anchorRef.current, peekRef.current].some((root) => root?.contains(node) === true)
    )
  }

  function arm(): void {
    if (state.kind === "shown") {
      return
    }
    dismiss()
    const armed = generation.current
    timer.current = setTimeout(() => {
      timer.current = undefined
      readExcerpt(requestOf(path, pointed)).then(
        (excerpt) => {
          const anchor = anchorOf(anchorRef.current)
          if (generation.current !== armed || anchor === undefined || !isShown(excerpt)) {
            return
          }
          setState({ kind: "shown", pointed, excerpt, anchor })
        },
        // 読めなかった回は出さないだけ。
        () => {},
      )
    }, FILE_EXCERPT_PEEK_DELAY_MS)
  }

  const peek = {
    onPointerEnter: (pointerType: string) => {
      if (pointerType !== "touch") {
        arm()
      }
    },
    onFocus: (target: Element) => {
      if (target.matches(":focus-visible")) {
        arm()
      }
    },
    onLeave: (next: EventTarget | null) => {
      if (!isInsidePeekOrAnchor(next)) {
        dismiss()
      }
    },
  }

  useDismissSignal({
    open: state.kind === "shown",
    rootRefs: [anchorRef, peekRef],
    onDismiss: (cause) => {
      // 閉じる前に戻す。出ている間の `onFocus` は待ちを始めないので、戻したフォーカスで浮きが出直さない。
      if (cause === "escape" && peekRef.current?.contains(document.activeElement) === true) {
        anchorRef.current?.focus()
      }
      dismiss()
    },
  })

  // 浮きはビューポートの座標に置くので、ページがスクロールしたら閉じる。浮きの中のスクロールでは閉じない。
  const shown = state.kind === "shown"
  // 出ている間は待ちが残っていないので、閉じるだけでよい。
  useEventListener(
    document,
    "scroll",
    (event) => {
      if (event.target instanceof Node && peekRef.current?.contains(event.target) === true) {
        return
      }
      generation.current += 1
      setState(CLOSED)
    },
    { enabled: shown, capture: true },
  )

  // 外したあとに待ちの応答が届いても出さない。
  useUnmountEffect(() => {
    clearTimeout(timer.current)
    generation.current += 1
  })

  return { state, anchorRef, peekRef, ...peek }
}

function requestOf(path: string, pointed: PointedLines): FileExcerptRequest {
  return pointed.kind === "lines" ? { path, ...pointed } : { kind: "file", path }
}

function isShown(excerpt: FileExcerpt): excerpt is ShownFileExcerpt {
  return !(
    excerpt.kind === "unavailable" &&
    (excerpt.reason === "untracked" || excerpt.reason === "unreadable")
  )
}

function anchorOf(node: HTMLSpanElement | null): PeekAnchor | undefined {
  if (node === null) {
    return undefined
  }
  const rects = node.getClientRects()
  const first = rects.item(0) ?? node.getBoundingClientRect()
  const last = rects.item(rects.length - 1) ?? node.getBoundingClientRect()
  return {
    layer: node.closest("dialog") ?? node.ownerDocument.body,
    firstLine: { left: first.left, top: first.top },
    lastLine: { left: last.left, bottom: last.bottom },
  }
}
