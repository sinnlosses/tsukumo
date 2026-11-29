import { afterEach, describe, expect, it } from "vitest"

import "../../../../../../src/browser/components/page/conversation/stores/composer-sign-ask.ts"
import { useComposerDraft } from "../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import { useArchitectureMapSelection } from "../../../../../../src/browser/features/architecture-map/architecture-map-selection.ts"
import type { MapViewBox } from "../../../../../../src/shared/architecture-map/map-view.ts"

afterEach(() => {
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
  useArchitectureMapSelection.setState({ badge: undefined, signAsk: undefined })
})

function box(extra: Partial<MapViewBox>): MapViewBox {
  return {
    id: "alpha",
    title: "アルファ",
    level: 2,
    external: false,
    hasChildren: false,
    paths: [],
    problems: [],
    ...extra,
  }
}

const SIGNED = box({ signCount: { total: 1, byKind: { cycle: 1 } } })

describe("兆候について聞く", () => {
  it("下書きに本文が入り、バッジが付き、置いた口は外れる", () => {
    useArchitectureMapSelection.getState().askSign(SIGNED)
    expect(useComposerDraft.getState().draft.text).toBe("循環依存 1件について聞きたい")
    expect(useArchitectureMapSelection.getState().badge?.id).toBe("alpha")
    expect(useArchitectureMapSelection.getState().signAsk).toBeUndefined()
  })

  it("書きかけの文は消えず、空行を挟んで足される", () => {
    useComposerDraft.getState().replaceDraft({ text: "打ちかけ", caret: 2 })
    useArchitectureMapSelection.getState().askSign(SIGNED)
    expect(useComposerDraft.getState().draft.text).toBe("打ちかけ\n\n循環依存 1件について聞きたい")
  })

  it("兆候が0件か欄の無いモジュールでは何も入らない", () => {
    useArchitectureMapSelection.getState().askSign(box({ signCount: { total: 0, byKind: {} } }))
    useArchitectureMapSelection.getState().askSign(box({}))
    expect(useComposerDraft.getState().draft.text).toBe("")
    expect(useArchitectureMapSelection.getState().badge).toBeUndefined()
  })
})
