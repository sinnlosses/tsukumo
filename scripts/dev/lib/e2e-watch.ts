// E2E が見張る画面の領域と、各 E2E ファイルの宣言 `WATCHED_REGIONS` の読み方。ブラウザだけが読むファイルを変えたとき、どの E2E を流すかを決める。
// 根から import で届くファイルはその領域に入るので、部品を足しても根は直さない。

import { keys } from "remeda"

import {
  arrayField,
  type AstNode,
  literalString,
  objectField,
  parseProgram,
  stringField,
} from "./ast-node.ts"

/** 画面の領域 → その領域の根の部品ファイル（リポジトリ直下からの相対パス）。 */
export const E2E_REGION_ROOTS = {
  main: [
    "src/browser/components/page/conversation/components/main-view/main-view.tsx",
    "src/browser/components/page/conversation/components/report-outline/report-outline.tsx",
  ],
  character: [
    "src/browser/components/page/conversation/components/character-view/character-view.tsx",
  ],
  chat: ["src/browser/components/page/conversation/components/chat-view/chat-view.tsx"],
  dispatch: ["src/browser/components/page/conversation/components/dispatch/dispatch.tsx"],
  sidebar: [
    "src/browser/components/frame/sidebar/sidebar.tsx",
    "src/browser/components/frame/sidebar/components/task-doing-count.tsx",
  ],
  "task-board": [
    "src/browser/components/page/conversation/components/requested-task-board/requested-task-board.tsx",
  ],
  "screen-nav": ["src/browser/components/frame/screen-nav/screen-nav.tsx"],
  "session-sidebar": [
    "src/browser/components/frame/session-sidebar/session-sidebar.tsx",
    "src/browser/components/frame/session-sidebar/components/session-sidebar-opener.tsx",
  ],
  // 会話の画面を開いたままでも、隠した `<Activity>` の中や画面の切り替えで DOM に入りうる。
  "other-screens": [
    "src/browser/components/page/achievement/achievement.tsx",
    "src/browser/components/page/achievement/components/diary-notice/diary-notice.tsx",
    "src/browser/components/page/character/character.tsx",
    "src/browser/components/page/report-archive/report-archive.tsx",
    "src/browser/components/page/token-usage/token-usage.tsx",
    "src/browser/components/app/design/design.tsx",
  ],
} as const satisfies Record<string, readonly string[]>

export type E2eRegion = keyof typeof E2E_REGION_ROOTS

const DECLARATION_NAME = "WATCHED_REGIONS"

const REGIONS = keys(E2E_REGION_ROOTS)

const WRAPPER_TYPES = new Set([
  "TSSatisfiesExpression",
  "TSAsExpression",
  "ParenthesizedExpression",
])

/**
 * E2E ファイルの本文のトップレベルの `export const WATCHED_REGIONS` が指す領域。
 * 既知の領域名の文字列リテラルだけでできた空でない配列でなければ、`"every"`（どの領域も見る）に倒す。
 */
export function readWatchedRegions(source: string): readonly E2eRegion[] | "every" {
  const declarator = arrayField(parseProgram("source.ts", source), "body")
    .filter((node) => stringField(node, "type") === "ExportNamedDeclaration")
    .map((node) => objectField(node, "declaration"))
    .filter((declaration) => stringField(declaration, "kind") === "const")
    .flatMap((declaration) => arrayField(declaration, "declarations"))
    .find((node) => stringField(objectField(node, "id"), "name") === DECLARATION_NAME)
  const value = unwrap(objectField(declarator, "init"))
  if (stringField(value, "type") !== "ArrayExpression") {
    return "every"
  }
  const regions = arrayField(value, "elements").flatMap(
    (element) => REGIONS.find((region) => region === literalString(element)) ?? [],
  )
  const elements: unknown = value === undefined ? undefined : Reflect.get(value, "elements")
  return Array.isArray(elements) && regions.length > 0 && regions.length === elements.length
    ? regions
    : "every"
}

function unwrap(node?: AstNode): AstNode | undefined {
  return WRAPPER_TYPES.has(stringField(node, "type") ?? "")
    ? unwrap(objectField(node, "expression"))
    : node
}
