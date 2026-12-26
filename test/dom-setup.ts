// `dom`・`dom-isolated` の2つの project の `setupFiles`。happy-dom の環境は vitest の設定が作る。

import { act, cleanup } from "@testing-library/react"
import type { Window } from "happy-dom"
import { afterAll, afterEach, vi } from "vitest"
import type { create, StateCreator, StoreApi } from "zustand"

type StoreReset = { readonly atInitial: () => boolean; readonly reset: () => void }

// 隔離なしの worker では、この準備のファイルがファイルごとに読み直される。
// store の記録と時計の関数の控えは、読み直しをまたいで残すため `globalThis` に置く。
// zustand の `create` の振る舞いは置換せず、生成した store を生成順に記録するだけ。
const createdStores = vi.hoisted((): StoreReset[] => {
  const key = "__tsukumoDomCreatedStores"
  const existing: unknown = Reflect.get(globalThis, key)
  if (Array.isArray(existing)) {
    return existing
  }
  const created: StoreReset[] = []
  Reflect.set(globalThis, key, created)
  return created
})

const TIMER_NAMES = ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] as const
const originalTimersKey = "__tsukumoDomOriginalTimers"
if (Reflect.get(globalThis, originalTimersKey) === undefined) {
  Reflect.set(
    globalThis,
    originalTimersKey,
    Object.fromEntries(TIMER_NAMES.map((name) => [name, Reflect.get(globalThis, name)])),
  )
}

vi.mock("zustand", async (importOriginal) => {
  const actual = await importOriginal<{ readonly create: typeof create }>()
  const record = <T>(store: StoreApi<T>): StoreApi<T> => {
    createdStores.push({
      atInitial: () => store.getState() === store.getInitialState(),
      reset: () => {
        store.setState(store.getInitialState(), true)
      },
    })
    return store
  }
  const recordingCreate = <T>(initializer?: StateCreator<T>) =>
    initializer === undefined
      ? (curried: StateCreator<T>) => record(actual.create(curried))
      : record(actual.create(initializer))
  return { ...actual, create: recordingCreate }
})

afterEach(() => {
  cleanup()
  act(() => {
    resetCreatedStores(createdStores.length + 1)
  })
})

// React の act() まわりの警告（テスト環境だと自動検出できない）を止める公式の合図。
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true)

// happy-dom の `fetch` は実際に接続しにいくので、差し替えていないテストでは通信させず失敗させる。
Reflect.set(globalThis, "fetch", () => Promise.reject(new TypeError("fetch failed")))

// happy-dom の `Animation.cancel()` は `finished` を誰も待っていなくても reject し、未処理の拒否になる。
// Astryx の動きが部品の取り外しで cancel するので、reject を受け止めておく。
const animationPrototype: unknown = Reflect.get(globalThis, "Animation")?.prototype
if (typeof animationPrototype === "object" && animationPrototype !== null) {
  const originalCancel: unknown = Reflect.get(animationPrototype, "cancel")
  if (typeof originalCancel === "function") {
    Reflect.set(
      animationPrototype,
      "cancel",
      function cancel(this: { finished: Promise<unknown> }) {
        this.finished.catch(() => undefined)
        return Reflect.apply(originalCancel, this, [])
      },
    )
  }
}

// happy-dom の `document` は `execCommand` を持たない。編集コマンドに対応しないブラウザと同じく false を返させる。
if (typeof Reflect.get(document, "execCommand") !== "function") {
  Reflect.set(document, "execCommand", () => false)
}

// happy-dom は `wbr` を箱として扱い、読み上げる名前の計算で前後に空白を入れる。ブラウザは入れないので行内に直す。
const inlineBreaks = document.createElement("style")
inlineBreaks.textContent = "wbr { display: inline }"
document.head.append(inlineBreaks)

// 持ち越しはファイルの境で起きるので、後始末はファイルの終わりに置く（it のあいだで残す前提を変えない）。
afterAll(() => {
  const originalTimers: unknown = Reflect.get(globalThis, originalTimersKey)
  for (const name of TIMER_NAMES) {
    Reflect.set(globalThis, name, Reflect.get(Object(originalTimers), name))
  }
  localStorage.clear()
  sessionStorage.clear()
  document.body.replaceChildren()
  // Astryx は pointer の事象で入力の手段を覚えるので、修飾キーなしの keydown で keyboard に戻す。
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }))
})

/** テストの中でページの URL を差し替える（ポートを見る部品のため）。 */
export function setPageUrl(url: string): void {
  const happyDOM: Window["happyDOM"] = Reflect.get(window, "happyDOM")
  happyDOM.setURL(url)
}

// モジュール直下の購読がほかの store を更新するので、1巡では収束しないことがある。全 store が初期状態になるまで反復する。
function resetCreatedStores(roundsLeft: number): void {
  const changed = createdStores.filter((store) => !store.atInitial())
  if (changed.length === 0) {
    return
  }
  if (roundsLeft === 0) {
    throw new Error("zustand の store が、初期化を反復しても初期状態に収束しない")
  }
  for (const store of changed) {
    store.reset()
  }
  resetCreatedStores(roundsLeft - 1)
}
