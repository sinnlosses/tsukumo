// 格子のページの、答え待ちの件数・次の答え待ちの部屋の選び方・ボタンとタブの題の描き込みの断片を、`node:vm` で評価して確かめる。

import { createContext, runInContext } from "node:vm"

import { describe, expect, it } from "vitest"

import { awaitingJumpScript } from "../../../scripts/hub/awaiting-jump-script.ts"

type Status = { readonly status: string }

function load(statuses: readonly string[], baseTitle = "tsukumo-hub") {
  const count = { textContent: "" }
  const labels = { value: "答え待ち" }
  const button = {
    hidden: true,
    querySelector: () => count,
    setAttribute: (name: string, value: string) => {
      if (name === "aria-label") labels.value = value
    },
  }
  const document = {
    title: baseTitle,
    querySelector: (selector: string) => (selector === ".jump-awaiting" ? button : undefined),
  }
  const roomStatuses: Status[] = statuses.map((status) => ({ status }))
  const context = createContext({ JSON, document, roomStatuses })
  runInContext(awaitingJumpScript(), context)
  return {
    button,
    labels,
    count,
    document,
    countAwaiting: (): number => Number(runInContext("countAwaiting()", context)),
    next: (ports: readonly number[], room: number): unknown =>
      runInContext(`nextAwaitingPort(${JSON.stringify(ports)}, ${String(room)})`, context),
    set: (index: number, status: string): void => {
      roomStatuses[index] = { status }
      runInContext("drawAwaitingJump()", context)
    },
  }
}

const PORTS = [7001, 7002, 7003, 7004]

describe("awaitingJumpScript", () => {
  it("答え待ちの語の部屋だけを数える", () => {
    const hub = load(["awaiting-answer", "working", "awaiting-answer", "none"])
    expect(hub.countAwaiting()).toBe(2)
  })

  it("並びの順で、いま選んでいる部屋の次の答え待ちの部屋を返し、最後の次は最初へ戻る", () => {
    const hub = load(["awaiting-answer", "working", "awaiting-answer", "awaiting-answer"])
    expect(hub.next(PORTS, 7001)).toBe(7003)
    expect(hub.next(PORTS, 7002)).toBe(7003)
    expect(hub.next(PORTS, 7003)).toBe(7004)
    expect(hub.next(PORTS, 7004)).toBe(7001)
  })

  it("答え待ちが選んでいる部屋だけなら、その部屋を返す。無ければ none", () => {
    expect(load(["working", "awaiting-answer", "none", "none"]).next(PORTS, 7002)).toBe(7002)
    expect(load(["working", "none", "none", "done"]).next(PORTS, 7002)).toBe("none")
  })

  it("sessionStorage から戻した答え待ちがあるときは、状態の語を受け取る前でもボタンを出し、題に件数を付ける", () => {
    const hub = load(["awaiting-answer", "none", "awaiting-answer"])
    expect(hub.button.hidden).toBe(false)
    expect(hub.count.textContent).toBe("2")
    expect(hub.document.title).toBe("? 2 · tsukumo-hub")
  })

  it("0件のあいだはボタンを隠してタブの題を元のままにし、件数が付くと「? n · 元の題」にする", () => {
    const hub = load(["none", "none"])
    hub.set(0, "none")
    expect(hub.button.hidden).toBe(true)
    expect(hub.document.title).toBe("tsukumo-hub")

    hub.set(0, "awaiting-answer")
    hub.set(1, "awaiting-answer")
    expect(hub.button.hidden).toBe(false)
    expect(hub.count.textContent).toBe("2")
    expect(hub.labels.value).toBe("答え待ち 2")
    expect(hub.document.title).toBe("? 2 · tsukumo-hub")

    hub.set(0, "working")
    hub.set(1, "done")
    expect(hub.button.hidden).toBe(true)
    expect(hub.document.title).toBe("tsukumo-hub")
  })
})
