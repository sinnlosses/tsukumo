import { describe, expect, it } from "vitest"

import { descendants, objectField, stringField } from "../../scripts/shared/ast-node.ts"
import { exportedSymbols } from "../../scripts/shared/export-symbol.ts"
import { listSourceFiles, parseSourceProgram, readSourceFile, SRC_ROOT } from "./source-file.ts"

const HOOK_NAME = /^use([A-Z]|$)/
const PRESENTER_FILE = /\/presentational-([^/]+\.tsx)$/

const HOOK_CALLING_PRESENTERS = {
  "browser/components/page/conversation/components/dispatch/presentational-composer.tsx":
    "入力欄の器で、狭い画面の判定・エディタの読み込みの状態・＋の面の開閉を自分のフックで持つ",
  "browser/components/page/conversation/components/work-strip/presentational-steps-list.tsx":
    "依頼全体の詳細の中身で、開いたときの行への着地を `useStepsLanding` で自分で呼ぶ",
  "browser/components/page/conversation/components/work-strip/presentational-workflow-agent-hand.tsx":
    "選んだエージェントの手元で、手順の全部を開いたかを `useState` で持つ",
  "browser/components/page/conversation/components/work-strip/presentational-workflow-diagram.tsx":
    "ワークフローの図で、矢印の座標の測定（`useWorkflowArrowPaths`）と矢印の印の id（`useId`）を自分で呼ぶ",
  "browser/features/task-board/presentational-task-board.tsx":
    "タスクのモーダルの器で、詳細を押したときの枠へのフォーカスを `useExternalSync` で移す",
  "browser/features/task-board/presentational-task-sheet.tsx":
    "サイドシートの器で、詳細を押したときの `<aside>` へのフォーカスを `useExternalSync` で移す",
} as const satisfies Record<string, string>

const UNPAIRED_PRESENTERS = {
  "browser/components/page/conversation/components/report-outline/presentational-session-detail-panel.tsx":
    "札の右隣に開くセッションの詳細で、セッション側の presenter が組む部品なので対の container が無い",
  "browser/components/page/conversation/components/report-outline/presentational-session-outline.tsx":
    "左の札のセッション側の中身で、札の container が直に組むので対の container が無い",
  "browser/components/page/conversation/components/work-strip/presentational-phase-detail.tsx":
    "フェーズの詳細の面の中身で、プログレスバーの presenter が組む部品なので対の container が無い",
  "browser/components/page/conversation/components/work-strip/presentational-steps-list.tsx":
    "依頼全体の詳細の中身で、プログレスバーの presenter が組む部品なので対の container が無い",
  "browser/components/page/conversation/components/work-strip/presentational-workflow-agent-hand.tsx":
    "選んだエージェントの手元で、ワークフローの図の presenter が組む部品なので対の container が無い",
  "browser/components/page/conversation/components/work-strip/presentational-workflow-diagram.tsx":
    "ワークフローの図で、依頼全体の詳細の presenter が組む部品なので対の container が無い",
  "browser/components/page/conversation/components/work-strip/presentational-workflow-main-box.tsx":
    "図の両端のメインの列と箱で、ワークフローの図の presenter が組む部品なので対の container が無い",
  "browser/features/task-board/presentational-draft-sort-sheet.tsx":
    "サイドシートの分類の場面の器で、サイドシートの container が場面で選んで組むので対の container が無い",
} as const satisfies Record<string, string>

const HOOKLESS_HOOK_FILES = {
  "browser/hooks/open-overlay.ts": "重なる面が開いているかを登録・問い合わせる関数だけを公開する",
  "browser/features/current-work/hooks/current-work-summary-lead.ts":
    "札の要約の先頭に出すものを畳む純関数だけを公開する",
  "browser/features/task-board/hooks/task-board-state.ts":
    "タスクのモーダルの表示上の状態の型と移り方の純関数だけを公開する",
  "browser/components/page/character/components/hooks/character-delete-band.ts":
    "キャラクターを消す帯の文言と送り先を畳む純関数だけを公開する",
  "browser/components/page/conversation/components/hooks/smooth-scroll.ts":
    "動きを減らす設定を読んで転がし方を決める DOM の関数だけを公開する",
  "browser/components/page/conversation/components/hooks/scroll-frame.ts":
    "本文の scroll を1フレームに1回配る `document` の購読だけを公開する",
  "browser/components/page/conversation/components/character-view/hooks/scroll-to-followed-row.ts":
    "立ち絵が従うセリフの行まで流れを送る DOM の関数だけを公開する",
  "browser/components/page/conversation/components/dispatch/hooks/next-step-card-jump.ts":
    "「次の一手」の区画へ寄せてフォーカスを移す DOM の関数だけを公開する",
} as const satisfies Record<string, string>

describe("container / presenter の分担", () => {
  it("presentational-*.tsx はフックを呼ばない（許可表を除く）", () => {
    expect(frozenDiff(presenterFiles().filter(callsHook), HOOK_CALLING_PRESENTERS)).toEqual({
      added: [],
      stale: [],
    })
  })

  it("presentational-<名前>.tsx の隣に <名前>.tsx がある（許可表を除く）", () => {
    const files = new Set(browserFiles())
    const unpaired = presenterFiles().filter((relPath) => !hasContainer(relPath, files))

    expect(frozenDiff(unpaired, UNPAIRED_PRESENTERS)).toEqual({ added: [], stale: [] })
  })

  it("hooks/ のファイルはフックを1つ以上公開する（許可表を除く）", () => {
    const hookless = hookDirectoryFiles().filter((relPath) => !exportsHook(relPath))

    expect(frozenDiff(hookless, HOOKLESS_HOOK_FILES)).toEqual({ added: [], stale: [] })
  })
})

function frozenDiff(
  violations: readonly string[],
  allowed: Readonly<Record<string, string>>,
): { readonly added: readonly string[]; readonly stale: readonly string[] } {
  const found = new Set(violations)
  return {
    added: violations.filter((relPath) => !Object.hasOwn(allowed, relPath)),
    stale: Object.keys(allowed).filter((relPath) => !found.has(relPath)),
  }
}

function presenterFiles(): readonly string[] {
  return browserFiles().filter((relPath) => PRESENTER_FILE.test(relPath))
}

function callsHook(relPath: string): boolean {
  return descendants(parseSourceProgram(readSourceFile(relPath), relPath)).some((node) => {
    const callee = objectField(node, "callee")
    return (
      stringField(node, "type") === "CallExpression" &&
      stringField(callee, "type") === "Identifier" &&
      HOOK_NAME.test(stringField(callee, "name") ?? "")
    )
  })
}

function hasContainer(relPath: string, files: ReadonlySet<string>): boolean {
  return files.has(relPath.replace(PRESENTER_FILE, "/$1"))
}

function hookDirectoryFiles(): readonly string[] {
  return browserFiles().filter((relPath) => relPath.split("/").slice(0, -1).includes("hooks"))
}

function exportsHook(relPath: string): boolean {
  return exportedSymbols(parseSourceProgram(readSourceFile(relPath), relPath)).some(({ name }) =>
    HOOK_NAME.test(name),
  )
}

function browserFiles(): readonly string[] {
  return listSourceFiles(SRC_ROOT).filter((relPath) => relPath.startsWith("browser/"))
}
