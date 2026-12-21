// ハブのページだけが持つ状態の持ち主。クリック・キー・部屋からの知らせを1つの入力の道 `onInput` で `reduceHubPage` に通し、
// ブラウザの覚え・タブの題・iframe のフォーカスへの書き込みを、状態の値の同一性で起こす。
// 部屋からの知らせは window の `message` を1か所で受け、送り主が登録簿の iframe のものだけを受ける。

import { useRef, useState, type RefCallback } from "react"

import { useEventListener } from "../../../../hooks/use-event-listener.ts"
import { useExternalSync } from "../../../../hooks/use-external-sync.ts"
import {
  GRID_DIGEST_REQUEST_MESSAGE_KIND,
  GRID_ROOM_EXPANDED_MESSAGE_KIND,
  type GridRoomDigest,
  type OptionTapState,
} from "../../../../lib/grid-key.ts"
import type { HubDialog } from "../domain/hub-dialog.ts"
import { readHubKey } from "../domain/hub-key.ts"
import {
  awaitingCount,
  type HubPageInput,
  hubTabTitle,
  initialHubPage,
  reduceHubPage,
  type RoomStatusEntry,
} from "../domain/hub-page.ts"
import type { HubRoom } from "../domain/hub-snapshot.ts"
import { type HubView, settleView } from "../domain/hub-view.ts"
import { readRoomMessage } from "../domain/room-message.ts"
import {
  loadHubView,
  loadRoomStatuses,
  saveHubView,
  saveRoomStatuses,
} from "../stores/hub-memory.ts"

export type HubPageModel = {
  /** 今の並びに合わせた表示。部屋が0件なら `no-room`。 */
  readonly view: HubView | "no-room"
  readonly statuses: ReadonlyMap<number, RoomStatusEntry>
  readonly digests: ReadonlyMap<number, GridRoomDigest>
  /** 吹き出しの「続き」で開いた部屋（port → 開いたときのセリフ）。 */
  readonly openedSpeeches: ReadonlyMap<number, string>
  /** キーの中継が整った（準備の知らせを送ってきた）部屋。 */
  readonly keyReady: ReadonlySet<number>
  readonly awaiting: number
  readonly dialog: HubDialog
  readonly onInput: (input: HubPageInput) => void
  /** 部屋のマスの iframe に付ける ref。付いているあいだ、その部屋の知らせを受ける。 */
  readonly frameRef: (port: number) => RefCallback<HTMLIFrameElement>
}

export function useHubPage(rooms: readonly HubRoom[]): HubPageModel {
  const ports = rooms.map((room) => room.port)
  const [state, setState] = useState(() => initialHubPage(loadHubView(), loadRoomStatuses()))
  const frames = useRef(new Map<number, HTMLIFrameElement>())
  const optionTap = useRef<OptionTapState>({})
  const view = settleView(state.view, ports)
  const awaiting = awaitingCount(ports, state.statuses)

  const onInput = (input: HubPageInput): void => {
    setState((current) => reduceHubPage(current, input, ports))
  }

  useEventListener(window, "message", (event) => {
    if (event.source === null) {
      return
    }
    const sender = [...frames.current].find(([, frame]) => frame.contentWindow === event.source)
    if (sender === undefined) {
      return
    }
    const [port, frame] = sender
    const origin = new URL(frame.src).origin
    const input = readRoomMessage(event.data, port, origin)
    if (input === "none") {
      return
    }
    if (input.kind === "room-ready") {
      frame.contentWindow?.postMessage({ kind: GRID_DIGEST_REQUEST_MESSAGE_KIND }, origin)
    }
    onInput(input)
  })

  useEventListener(window, "keydown", (event) => {
    if (state.dialog.kind !== "none") {
      return
    }
    const read = readHubKey(
      optionTap.current,
      event,
      event.timeStamp,
      view === "no-room" ? "no-room" : view.view,
    )
    optionTap.current = read.tap
    if (read.input === "none") {
      return
    }
    event.preventDefault()
    onInput(read.input)
  })

  useExternalSync(() => {
    if (state.view !== "unset") {
      saveHubView(state.view)
    }
  }, [state.view])

  useExternalSync(() => {
    saveRoomStatuses(state.statuses)
  }, [state.statuses])

  useExternalSync(() => {
    document.title = hubTabTitle(awaiting)
  }, [awaiting])

  useExternalSync(() => {
    if (state.focus.to === "grid") {
      if (document.activeElement instanceof HTMLIFrameElement) {
        document.activeElement.blur()
      }
      window.focus()
      return
    }
    const frame = state.focus.to === "room" ? frames.current.get(state.focus.port) : undefined
    if (frame === undefined) {
      return
    }
    frame.focus()
    frame.contentWindow?.postMessage(
      { kind: GRID_ROOM_EXPANDED_MESSAGE_KIND },
      new URL(frame.src).origin,
    )
  }, [state.focus])

  return {
    view,
    statuses: state.statuses,
    digests: state.digests,
    openedSpeeches: state.openedSpeeches,
    keyReady: state.keyReady,
    awaiting,
    dialog: state.dialog,
    onInput,
    frameRef: (port) => (frame) => {
      if (frame === null) {
        return undefined
      }
      frames.current.set(port, frame)
      return () => {
        frames.current.delete(port)
      }
    },
  }
}
