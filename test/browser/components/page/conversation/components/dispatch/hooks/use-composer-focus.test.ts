import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { ComposerSurface } from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/domain/composer-surface.ts"
import { useComposerFocusTiming } from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/hooks/use-composer-focus.ts"
import { acquireOverlay } from "../../../../../../../../src/browser/lib/open-overlay.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../../src/shared/session/session-state.ts"
import { embedInGrid } from "../../../../../../grid-parent.ts"
import { putSession, putState } from "../../../../../../session-store.ts"

const RUNNING = { kind: "running", startedAt: 0 } as const satisfies SessionState["turn"]
const ENDED = {
  kind: "finished",
  startedAt: 0,
  finishedAt: 100,
  ending: { kind: "ended" },
} as const satisfies SessionState["turn"]

let releases: (() => void)[] = []

afterEach(() => {
  cleanup()
  for (const release of releases) {
    release()
  }
  releases = []
  document.body.innerHTML = ""
})

/** `turn` のやり取りで入力欄のフォーカスの時機を回し、入力欄のサーフェスが受けたフォーカスの回数を返す口を渡す。 */
function renderAt(turn: SessionState["turn"]): () => number {
  let focused = 0
  const surface: ComposerSurface = {
    focus: () => {
      focused += 1
    },
    blur: () => {},
    caret: () => 0,
    replace: () => {},
    reset: () => {},
  }
  putSession({ ...INITIAL_SESSION_STATE, turn })
  renderHook(() => {
    useComposerFocusTiming({ current: surface })
  })
  return () => focused
}

function close(): void {
  act(() => {
    putState({ ...INITIAL_SESSION_STATE, turn: ENDED })
  })
}

describe("useComposerFocusTiming（やり取りが閉じたとき）", () => {
  it("フォーカスがメインビューの外にあれば、入力欄へ入れる", () => {
    const focusedCount = renderAt(RUNNING)
    const outside = document.createElement("button")
    document.body.append(outside)
    outside.focus()

    close()

    expect(focusedCount()).toBe(1)
  })

  it("重なる面（ダイアログなど）が開いていれば、入力欄へ移さない", () => {
    const focusedCount = renderAt(RUNNING)
    releases = [acquireOverlay()]

    close()

    expect(focusedCount()).toBe(0)
  })
})

describe("useComposerFocusTiming（格子の枠の中）", () => {
  it("部屋の文書がフォーカスを持たなければ、やり取りが閉じても入力欄へ移さない", () => {
    embedInGrid()
    vi.spyOn(document, "hasFocus").mockReturnValue(false)
    const focusedCount = renderAt(RUNNING)

    close()

    expect(focusedCount()).toBe(0)
  })

  it("部屋の文書がフォーカスを持たなければ、閉じたやり取りでマウントしても入力欄へ移さない", () => {
    embedInGrid()
    vi.spyOn(document, "hasFocus").mockReturnValue(false)

    const focusedCount = renderAt(ENDED)

    expect(focusedCount()).toBe(0)
  })

  it("部屋の文書がフォーカスを持てば、やり取りが閉じたら入力欄へ入れる", () => {
    embedInGrid()
    vi.spyOn(document, "hasFocus").mockReturnValue(true)
    const focusedCount = renderAt(RUNNING)

    close()

    expect(focusedCount()).toBe(1)
  })
})

describe("useComposerFocusTiming（単独のタブ）", () => {
  it("文書がフォーカスを持たなくても、やり取りが閉じたら入力欄へ入れる", () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(false)
    const focusedCount = renderAt(RUNNING)

    close()

    expect(focusedCount()).toBe(1)
  })
})
