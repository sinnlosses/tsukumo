// テストが共有する `SessionEvent` の作り手。イベントの形を直書きせず、ここから作る。

import type { RecordedPromptImage } from "../../src/shared/session-driver/prompt-image.ts"
import type { SessionEvent } from "../../src/shared/session/session-event.ts"
import { characterChangedEvent, characterPackEntry, shownPortraits } from "./character.ts"
import { checkedSessionId } from "./session-id.ts"

export function requestEvent(
  text = "架空の依頼",
  images: readonly RecordedPromptImage[] = [],
): SessionEvent {
  return { kind: "request", text, images, documents: [] }
}

/** 何も運ばない `session-info`。要る欄だけ上書きする。 */
export function sessionInfoEvent(
  overrides: Partial<Extract<SessionEvent, { kind: "session-info" }>> = {},
): SessionEvent {
  return {
    kind: "session-info",
    sessionId: checkedSessionId("s-1"),
    model: undefined,
    permissionMode: undefined,
    slashCommands: [],
    terminalSlashCommands: [],
    skillNames: [],
    agentNames: [],
    ...overrides,
  }
}

/** 見た目の編集・作る・消すが書けたときに流し直す `character-changed`（手で書いた架空のパック）。 */
export const CHARACTER_EVENT: SessionEvent = characterChangedEvent({
  ...shownPortraits({ default: "/character/default.png?v=fictional@2" }),
})

/** 一覧を読み直したときに流し直す `character-changed`（{@link CHARACTER_EVENT} と見分けられるよう、ホームへ足された架空のパックを含む）。 */
export const REFRESHED_CHARACTER_EVENT: SessionEvent = characterChangedEvent({}, [
  characterPackEntry("fictional", "架空の精霊"),
  characterPackEntry("fictional-added", "足された精霊"),
])

/** アイテムの一覧・席を変えられたときに流し直す `items-changed`（空の一覧）。 */
export const ITEMS_EVENT: SessionEvent = { kind: "items-changed", items: [], seats: {} }
