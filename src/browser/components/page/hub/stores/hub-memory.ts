// ハブのページがブラウザに覚える3つ（表示と選んだ部屋・部屋ごとの状態の語と未読・サイドバーの幅）の読み書き。
// 鍵の名前と保存の形は文字列のページ（`/room-grid`）と同じにし、同じタブ・同じオリジンで互いに読めるようにする。

import { z } from "zod"

import {
  localPreference,
  type LocalPreferenceCodec,
  sessionPreference,
} from "../../../../utils/local-preference.ts"
import type { RoomStatusEntry } from "../domain/hub-page.ts"
import type { HubView } from "../domain/hub-view.ts"
import { roomStatusSchema } from "../domain/room-message.ts"

const viewPreference = sessionPreference(
  "tsukumo-hub-view",
  z.union([z.object({ view: z.enum(["grid", "list", "full"]), port: z.number() }), z.undefined()]),
  undefined,
)

/** 壊れた項は項ごとに捨てるので、ここでは port ごとの値の形を見ない。 */
const roomStatusesPreference = sessionPreference(
  "tsukumo-hub-room-statuses",
  z.record(z.string(), z.unknown()),
  {},
)

const roomStatusEntrySchema = z.object({
  status: roomStatusSchema,
  endedWhileCollapsed: z.boolean(),
})

/** 幅は JSON でなく数の文字列（`"320"`）で保存する。 */
const pxCodec: LocalPreferenceCodec<number | undefined> = {
  parse: (raw) => Number(raw),
  serialize: (value) => String(value),
}

const listWidthPreference = localPreference<number | undefined>(
  "tsukumo-hub-list-width",
  z.union([z.number().positive(), z.undefined()]),
  undefined,
  pxCodec,
)

export function loadHubView(): HubView | "unset" {
  const saved = viewPreference.load()
  return saved === undefined ? "unset" : { view: saved.view, room: saved.port }
}

export function saveHubView(view: HubView): void {
  viewPreference.save({ view: view.view, port: view.room })
}

export function loadRoomStatuses(): ReadonlyMap<number, RoomStatusEntry> {
  return new Map(
    Object.entries(roomStatusesPreference.load()).flatMap(([key, value]) => {
      const port = Number(key)
      const entry = roomStatusEntrySchema.safeParse(value)
      return Number.isInteger(port) && entry.success ? [[port, entry.data] as const] : []
    }),
  )
}

export function saveRoomStatuses(statuses: ReadonlyMap<number, RoomStatusEntry>): void {
  roomStatusesPreference.save(
    Object.fromEntries([...statuses].map(([port, entry]) => [String(port), entry])),
  )
}

/** 覚えた幅。動かしていない・読めないときは `undefined`（既定の幅にする）。 */
export const loadHubListWidth: () => number | undefined = listWidthPreference.load

export function saveHubListWidth(px: number): void {
  listWidthPreference.save(px)
}

export const forgetHubListWidth: () => void = listWidthPreference.remove
