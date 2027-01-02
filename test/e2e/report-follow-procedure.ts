// 書いているあいだの追従と完了したときの位置を、毎フレームの記録で確かめる手順。Chromium と WebKit の E2E が同じ手順を流す。

import type { Page } from "playwright-core"

import { expect } from "./room-fixture.ts"
import type { ScenarioOptions, ScenarioRoom } from "./scenario-open.ts"

/** 手順が要る部屋の形。部品が 120 ミリ秒間隔で届き、レポートは面の高さの数倍になる。 */
export const REPORT_FOLLOW_ROOM = {
  scene: "report-follow",
  domRoots: [],
} as const satisfies Omit<ScenarioOptions, "scenario" | "viewport">

export const REPORT_FOLLOW_VIEWPORTS = ["large", "phone"] as const

/** 上へ送って読む場所。どれも `report-follow` の中の字で、括弧は完了のあとの行き先。 */
export const READ_PLACES = {
  "書きかけの節（確定版の同じ節）": "架空の町ごとの数",
  "中間レポートの節（作業の経過に畳まれる）": "架空の途中の見立て",
  "前のセリフ（作業の経過に畳まれる）": "もう少し見るね",
} as const satisfies Record<string, string>

/** 副画素の丸め（1px まで）。 */
export const TOLERANCE_PX = 1

/** 位置が替わったフレームで許す不透明度。 */
const HIDDEN_OPACITY = 0.1

type ChartHeight = { readonly block: number; readonly canvas: number }

/** 1フレームの記録。`place` は字の上端で、描かれていなければ無い。 */
type Frame = {
  readonly top: number
  readonly last: number
  readonly opacity: number
  readonly visibleCharts: readonly ChartHeight[]
  readonly place?: number
}

/** 下端を見ていれば、増えるたびに途中の位置を通って末尾まで進み、戻らない。 */
export async function followToTail(room: ScenarioRoom): Promise<void> {
  const page = await startRecording(room)
  await room.waitForEvent("report-draft-component", 15)
  await settle(page)

  const frames = await framesOf(page)
  expect(topDrops(frames)).toEqual([])
  const between = frames.filter(({ top, last }) => top > TOLERANCE_PX && last - top > TOLERANCE_PX)
  expect(new Set(between.map(({ top }) => Math.round(top))).size).toBeGreaterThan(20)
  const settled = frames.at(-1)
  expect(settled?.last).toBeGreaterThan(1000)
  expect((settled?.last ?? 0) - (settled?.top ?? 0)).toBeLessThanOrEqual(TOLERANCE_PX)
}

/** 末尾を見ていれば、完了したとき、消えているあいだに頭へ移り、移動の途中も、表れ始めてからの高さの変化も見えない。 */
export async function fadeToHead(room: ScenarioRoom): Promise<void> {
  const page = await startRecording(room)
  await room.waitForEvent("report-draft-component", 15)
  await settle(page)
  const from = (await framesOf(page)).length
  await room.waitForEvent("turn-finished")
  await page.waitForSelector('[data-main-view-content="report"]')
  await settle(page)

  const frames = (await framesOf(page)).slice(from - 1)
  const moved = frames.findIndex(({ top }) => top <= TOLERANCE_PX)
  expect(frames[moved - 1]?.top).toBeGreaterThan(1000)
  expect(frames[moved]?.opacity).toBeLessThan(HIDDEN_OPACITY)
  expect(Math.max(...frames.slice(moved).map(({ top }) => top))).toBeLessThanOrEqual(TOLERANCE_PX)
  expect(frames.at(-1)?.opacity).toBe(1)

  const [first, ...rest] = frames.slice(moved).filter(({ opacity }) => opacity > 0)
  expect(first?.visibleCharts.length).toBeGreaterThan(0)
  expect(rest.find((frame) => first === undefined || !isSteady(first, frame))).toBeUndefined()
}

/** 追従の最中にホイールを上へ回すと止まり、そのあと部品が届いても読んでいる場所が動かない。 */
export async function stopByWheel(room: ScenarioRoom): Promise<void> {
  const page = await startRecording(room, "架空の町ごとの数")
  await room.waitForEvent("report-draft-component", 8)
  await moveOverPaper(page)
  for (let turned = 0; turned < 6; turned += 1) {
    await page.mouse.wheel(0, -100)
  }
  await settle(page)
  const before = (await framesOf(page)).at(-1)
  await room.waitForEvent("report-draft-component", 15)
  await settle(page)

  const after = (await framesOf(page)).at(-1)
  expect((after?.last ?? 0) - (after?.top ?? 0)).toBeGreaterThan(200)
  expect(Math.abs((after?.place ?? NaN) - (before?.place ?? NaN))).toBeLessThanOrEqual(TOLERANCE_PX)
}

/** 上へ送って読んでいれば、書いているあいだも完了したときも、読んでいる字が動かない。 */
export async function keepReadingPlace(room: ScenarioRoom, text: string): Promise<void> {
  const page = await startRecording(room, text)
  await room.waitForEvent("report-draft-component", 11)
  await moveOverPaper(page)
  await scrollUpTo(page)
  await settle(page)
  const from = (await framesOf(page)).length - 1

  await room.waitForEvent("turn-finished")
  await settle(page)
  // 「作業の経過」の開く動きが終わるまでのずれも見る。
  await settle(page)

  const read = (await framesOf(page)).slice(from).map(({ place }) => place)
  const start = read[0] ?? NaN
  const drifts = read.map((place) => Math.abs((place ?? NaN) - start))
  expect(drifts.filter((drift) => !(drift <= TOLERANCE_PX))).toEqual([])
}

/** 部品が流れ始める前の間合いで動きを出し、毎フレームの記録を始める。 */
export async function startRecording(room: ScenarioRoom, text = ""): Promise<Page> {
  const { page } = room
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.evaluate((wanted) => {
    const main = document.querySelector('main[data-region="main"]')
    if (main === null) {
      throw new Error("メインビューが無い")
    }
    const placeOf = (): number | undefined => {
      const texts = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
      while (texts.nextNode() !== null) {
        const parent = texts.currentNode.parentElement
        if (
          wanted !== "" &&
          parent !== null &&
          texts.currentNode.textContent?.includes(wanted) === true &&
          parent.getBoundingClientRect().height > 0
        ) {
          return parent.getBoundingClientRect().top
        }
      }
      return undefined
    }
    const frames: unknown[] = []
    Reflect.set(window, "reportFollowFrames", frames)
    const record = (): void => {
      const content = main.querySelector("[data-main-view-content]")
      const view = main.getBoundingClientRect()
      const visibleCharts = [...main.querySelectorAll(".chart-block")].flatMap((block) => {
        const box = block.getBoundingClientRect()
        const canvas = block.querySelector("canvas")
        return canvas === null ||
          box.height === 0 ||
          box.bottom <= view.top ||
          box.top >= view.bottom
          ? []
          : [{ block: box.height, canvas: canvas.getBoundingClientRect().height }]
      })
      const place = placeOf()
      frames.push({
        top: main.scrollTop,
        last: main.scrollHeight - main.clientHeight,
        opacity: content === null ? 1 : Number(getComputedStyle(content).opacity),
        visibleCharts,
        ...(place === undefined ? {} : { place }),
      })
      requestAnimationFrame(record)
    }
    record()
  }, text)
  return page
}

export function framesOf(page: Page): Promise<readonly Frame[]> {
  return page.evaluate(() => Reflect.get(window, "reportFollowFrames"))
}

/** 位置・面の長さ・不透明度・字の位置が 20 フレーム続けて替わらなくなるまで待つ。 */
export async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const frames: readonly unknown[] = Reflect.get(window, "reportFollowFrames")
    const recent = frames.slice(-20).map((frame) => JSON.stringify(frame))
    return recent.length === 20 && new Set(recent).size === 1
  })
}

export async function moveOverPaper(page: Page): Promise<void> {
  const box = await page.locator('main[data-region="main"]').boundingBox()
  if (box === null) {
    throw new Error("メインビューが見えない")
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
}

/** 字が札の頭より下に見え、下端から十分に離れるまで、ホイールで上へ送る。 */
export async function scrollUpTo(page: Page): Promise<void> {
  const box = await page.locator('main[data-region="main"]').boundingBox()
  const upper = (box?.y ?? 0) + 100
  for (let turned = 0; turned < 80; turned += 1) {
    const frame = (await framesOf(page)).at(-1)
    const place = frame?.place ?? -Infinity
    if (turned >= 3 && place > upper && (frame?.last ?? 0) - (frame?.top ?? 0) > 250) {
      return
    }
    await page.mouse.wheel(0, -100)
    await page.waitForTimeout(30)
  }
  throw new Error("読む場所まで送れなかった")
}

function isSteady(from: Frame, frame: Frame): boolean {
  const measuresOf = ({ top, last, visibleCharts }: Frame): readonly number[] => [
    top,
    last,
    ...visibleCharts.flatMap(({ block, canvas }) => [block, canvas]),
  ]
  const start = measuresOf(from)
  const now = measuresOf(frame)
  return (
    now.length === start.length &&
    now.every((measure, index) => Math.abs(measure - (start[index] ?? NaN)) <= TOLERANCE_PX)
  )
}

function topDrops(frames: readonly Frame[]): readonly (readonly [number, number])[] {
  return frames.flatMap(({ top }, index) => {
    const previous = frames[index - 1]?.top ?? top
    return previous - top > TOLERANCE_PX ? [[previous, top] as const] : []
  })
}
