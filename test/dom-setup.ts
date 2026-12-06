// `dom` の project の `setupFiles`。happy-dom の環境は vitest の設定が作る。

import { act, cleanup } from "@testing-library/react"
import type { Window } from "happy-dom"
import { afterEach, vi } from "vitest"
import type { create, StateCreator, StoreApi } from "zustand"

type StoreReset = { readonly atInitial: () => boolean; readonly reset: () => void }

// zustand の `create` の振る舞いは置換せず、生成した store を生成順に記録するだけ。
const createdStores = vi.hoisted((): StoreReset[] => [])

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
