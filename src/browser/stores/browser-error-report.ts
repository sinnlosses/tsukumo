// ブラウザの例外を診断ログへ送る。送れなくても諦める（再送しない）。
// 運ぶのは経路・`error.name`・スタックの先頭数フレームの行列と束のファイル名・React の部品名だけで、`message` は読まない。

import {
  BROWSER_ERROR_COMPONENT_PATTERN,
  BROWSER_ERROR_FILE_PATTERN,
  type BrowserErrorFrame,
  type BrowserErrorRoute,
  DIAGNOSTIC_BROWSER_ERROR_MAX_COMPONENTS,
  DIAGNOSTIC_BROWSER_ERROR_MAX_FRAMES,
  toBrowserErrorName,
} from "../../shared/diagnostic/diagnostic-record.ts"
import { useSession } from "./session.ts"

/** `componentStack` は React が描画の失敗に添える部品の並び（`ErrorInfo.componentStack`）。 */
export function reportBrowserError(
  route: BrowserErrorRoute,
  error: unknown,
  componentStack?: string,
): void {
  // `window` の `error` で `null` が届くのは ResizeObserver の通知など、中身を持たない仕様の通知だけなので送らない
  if (route === "onerror" && error === null) {
    return
  }
  const components = componentStack === undefined ? undefined : componentNames(componentStack)
  void useSession.getState().dispatch.diagnostic.reportBrowserError({
    route,
    errorName: error instanceof Error ? toBrowserErrorName(error.name) : "other",
    frames: stackFrames(error),
    ...(components === undefined ? {} : { components }),
  })
}

/** V8 形式の `error.stack`（`    at <関数> (<file>:<line>:<column>)` / `    at <file>:<line>:<column>`）。 */
const STACK_FRAME = /^\s*at\s+(?:.*\s+\()?(.+):(\d+):(\d+)\)?\s*$/

/** `componentStack` の1行（`    at <部品名> (<file>:<line>:<column>)` / `    at <部品名>`）の部品名。 */
const COMPONENT_FRAME = /^\s*at\s+(\S+)/

/**
 * 1行目より後の行からフレームの形の行だけを拾う。
 * `message` が複数行だと、その続きの行がスタックの頭に並ぶので、行の位置で切らない。
 */
function stackFrames(error: unknown): readonly BrowserErrorFrame[] {
  if (!(error instanceof Error) || error.stack === undefined) {
    return []
  }
  return error.stack
    .split("\n")
    .slice(1)
    .flatMap(parseStackFrame)
    .slice(0, DIAGNOSTIC_BROWSER_ERROR_MAX_FRAMES)
}

function parseStackFrame(stackLine: string): readonly BrowserErrorFrame[] {
  const matched = STACK_FRAME.exec(stackLine)
  if (matched === null) {
    return []
  }
  const [, file = "", line, column] = matched
  const position = { line: Number(line), column: Number(column) }
  const source = frameSourceOf(file)
  if (source.kind === "other") {
    return [{ origin: "other", ...position }]
  }
  return [
    {
      origin: "bundle",
      ...position,
      ...(BROWSER_ERROR_FILE_PATTERN.test(source.fileName) ? { file: source.fileName } : {}),
    },
  ]
}

type FrameSource =
  | { readonly kind: "other" }
  | { readonly kind: "bundle"; readonly fileName: string }

function frameSourceOf(file: string): FrameSource {
  try {
    const url = new URL(file, window.location.href)
    return url.origin === window.location.origin
      ? { kind: "bundle", fileName: url.pathname.split("/").at(-1) ?? "" }
      : { kind: "other" }
  } catch {
    // URL として読めない発生元は other に分類する
    return { kind: "other" }
  }
}

function componentNames(componentStack: string): readonly string[] {
  return componentStack
    .split("\n")
    .flatMap((stackLine) => {
      const name = COMPONENT_FRAME.exec(stackLine)?.[1]
      return name !== undefined && BROWSER_ERROR_COMPONENT_PATTERN.test(name) ? [name] : []
    })
    .slice(0, DIAGNOSTIC_BROWSER_ERROR_MAX_COMPONENTS)
}
