import { vi } from "vitest"

import { PHONE_SHORT_QUERY } from "../../src/browser/hooks/use-phone-width.ts"

/**
 * ビューポートが狭い画面（760px 以下）に当たるか、という `matchMedia` の答えを差し替える。
 * 背の低い窓（`PHONE_SHORT_QUERY`）は `short` を渡したときだけ当たる。戻すのは `vi.restoreAllMocks()`。
 */
export function stubPhoneWidth(matches: boolean, short = false): void {
  stubMediaQuery(matches, { [PHONE_SHORT_QUERY]: matches && short })
}

/**
 * `matchMedia` の答えを差し替え、あとから `change` で答えを替えて `change` を発火できるようにする。
 * 答えは `fixed` に書いたクエリのほかは同じものを返す。戻すのは `vi.restoreAllMocks()`。
 */
export function stubMediaQuery(
  initial: boolean,
  fixed: Readonly<Record<string, boolean>> = {},
): {
  readonly change: (next: boolean) => void
  readonly listening: () => number
} {
  const lists: FakeMediaQueryList[] = []
  let matches = initial
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const list = new FakeMediaQueryList(query, () => fixed[query] ?? matches)
    lists.push(list)
    return list
  })
  return {
    change(next: boolean): void {
      matches = next
      for (const list of lists) {
        list.dispatchEvent(new Event("change"))
      }
    },
    listening(): number {
      return lists.reduce((sum, list) => sum + list.listening, 0)
    },
  }
}

class FakeMediaQueryList extends EventTarget implements MediaQueryList {
  onchange = null
  listening = 0
  readonly media: string
  readonly read: () => boolean
  constructor(media: string, read: () => boolean) {
    super()
    this.media = media
    this.read = read
  }
  get matches(): boolean {
    return this.read()
  }
  override addEventListener(...args: Parameters<EventTarget["addEventListener"]>): void {
    this.listening += 1
    super.addEventListener(...args)
  }
  override removeEventListener(...args: Parameters<EventTarget["removeEventListener"]>): void {
    this.listening -= 1
    super.removeEventListener(...args)
  }
  addListener(): void {}
  removeListener(): void {}
}
