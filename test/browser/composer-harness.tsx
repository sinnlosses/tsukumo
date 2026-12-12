// Composer を描くテストが共有する、描画の入口と、テスト間で残るストアの後始末。

import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import { vi } from "vitest"

import { Composer } from "../../src/browser/components/page/conversation/components/dispatch/composer.tsx"
import { useComposerDraft } from "../../src/browser/components/page/conversation/stores/composer-draft.ts"
import { useInquiryDraft } from "../../src/browser/components/page/conversation/stores/inquiry-draft.ts"
import { useInquiryJump } from "../../src/browser/stores/inquiry-jump.ts"
import { INITIAL_SESSION_STATE, type SessionState } from "../../src/shared/session/session-state.ts"
import { typedElement } from "../typed-element.ts"
import { createTestQueryClient } from "./query-client.tsx"
import { type CommandSpy, putSession } from "./session-store.ts"

// `@` 補完は `useQuery`（`FileSuggestions`）で一覧を取るので `QueryClientProvider` が要る。
// キャッシュはテストをまたがせないので、テストごとに新しい `QueryClient` を作る。
export function renderComposer(
  stateOverrides: Partial<SessionState> = {},
  dispatch: CommandSpy = () => {},
): void {
  putSession({ ...INITIAL_SESSION_STATE, ...stateOverrides }, dispatch)
  const client = createTestQueryClient()
  render(
    <QueryClientProvider client={client}>
      <Composer />
    </QueryClientProvider>,
  )
}

export function textArea(): HTMLTextAreaElement {
  return typedElement(
    screen.getByPlaceholderText(/依頼を書く/),
    HTMLTextAreaElement,
    "依頼の入力欄",
  )
}

/** `afterEach` から呼ぶ。 */
export function resetComposerTest(): void {
  vi.unstubAllGlobals()
  localStorage.clear()
  cleanup()
  // 組み立て中の答えはモジュール単位で残るので、次のテストへ持ち越さない。
  useInquiryDraft.setState(useInquiryDraft.getInitialState(), true)
  useInquiryJump.setState(useInquiryJump.getInitialState(), true)
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
}
