import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach } from "vitest"

import type { ComposerKey } from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/domain/composer-surface.ts"
import { useComposer } from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/hooks/use-composer.ts"
import { useComposerDraft } from "../../../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import { useInquiryDraft } from "../../../../../../../../src/browser/components/page/conversation/stores/inquiry-draft.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../../src/shared/session/session-state.ts"
import { queryClientWrapper } from "../../../../../../query-client.tsx"
import { type CommandSpy, putSession } from "../../../../../../session-store.ts"

export function registerComposerCleanup(): void {
  afterEach(() => {
    cleanup()
    localStorage.clear()
    // 組み立て中の答えはモジュール単位で残るので、次のテストへ持ち越さない。
    useInquiryDraft.setState(useInquiryDraft.getInitialState(), true)
    useComposerDraft.setState(useComposerDraft.getInitialState(), true)
  })
}

export const BOX = {
  id: "架空の箱",
  title: "架空の表示名",
  summary: "架空の役割",
  level: 2,
  external: false,
  hasChildren: false,
  paths: [],
  problems: [],
} as const

export function renderUseComposer(
  stateOverrides: Partial<SessionState> = {},
  spy: CommandSpy = () => {},
): { readonly result: { readonly current: ReturnType<typeof useComposer> } } {
  putSession({ ...INITIAL_SESSION_STATE, ...stateOverrides }, spy)
  const { result } = renderHook(() => useComposer(), { wrapper: queryClientWrapper() })
  return { result }
}

/** 打った文面（キャレットは既定で末尾）。 */
export function type(
  result: { readonly current: ReturnType<typeof useComposer> },
  value: string,
  caret = value.length,
): void {
  act(() => {
    result.current.input.onChange({ text: value, caret })
  })
}

type PressedKey = ComposerKey & { readonly prevented: () => boolean }

export function key(
  value: string,
  modifiers: {
    readonly ctrl?: boolean
    readonly meta?: boolean
    readonly shift?: boolean
  } = {},
): PressedKey {
  let prevented = false
  return {
    key: value,
    ctrlKey: modifiers.ctrl ?? false,
    metaKey: modifiers.meta ?? false,
    shiftKey: modifiers.shift ?? false,
    keyCode: 0,
    isComposing: false,
    preventDefault: () => {
      prevented = true
    },
    prevented: () => prevented,
  }
}

export function press(
  result: { readonly current: ReturnType<typeof useComposer> },
  pressed: PressedKey,
): PressedKey {
  act(() => {
    result.current.input.onKeyDown(pressed)
  })
  return pressed
}
