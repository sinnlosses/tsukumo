import { describe, expect, it } from "vitest"

import type {
  BringViewToFrontResult,
  Host,
  HostResult,
} from "../../../../src/server/host/core/host.ts"
import { presentView } from "../../../../src/server/host/core/view-presentation.ts"

const URL = "http://127.0.0.1:4321/?t=架空"
const OK = { kind: "ok" } as const
const FAILED = { kind: "failed", reason: "架空の理由" } as const

/** 呼ばれた口の名前を順に残すホスト。渡していない口は持たない。 */
function recordingHost(answers: {
  readonly bringViewToFront?: BringViewToFrontResult
  readonly showView?: HostResult
  readonly bringToFront?: HostResult
}): { readonly host: Host; readonly calls: readonly string[] } {
  const { bringViewToFront, showView = OK, bringToFront } = answers
  const calls: string[] = []
  return {
    calls,
    host: {
      openFile: () => Promise.reject(new Error("開かない")),
      ...(bringViewToFront !== undefined && {
        bringViewToFront: async () => {
          calls.push("bringViewToFront")
          return bringViewToFront
        },
      }),
      showView: async () => {
        calls.push("showView")
        return showView.kind === "failed"
          ? showView
          : {
              kind: "ok",
              close: () => Promise.reject(new Error("閉じない")),
              ...(bringToFront !== undefined && {
                bringToFront: async () => {
                  calls.push("bringToFront")
                  return bringToFront
                },
              }),
            }
      },
    },
  }
}

describe("presentView", () => {
  it.each([
    {
      name: "繋がっているページがあれば、開いているタブを前に出すだけ",
      connected: true,
      answers: { bringViewToFront: OK, bringToFront: OK },
      calls: ["bringViewToFront"],
    },
    {
      name: "繋がっていても、タブがホストに無ければ開いて前に出す",
      connected: true,
      answers: { bringViewToFront: { kind: "missing" }, bringToFront: OK },
      calls: ["bringViewToFront", "showView", "bringToFront"],
    },
    {
      name: "1つも繋がっていなければ、残っているタブを探さず開いて前に出す",
      connected: false,
      answers: { bringViewToFront: OK, bringToFront: OK },
      calls: ["showView", "bringToFront"],
    },
    {
      name: "タブを前に出せないホストは、繋がっていても開く",
      connected: true,
      answers: {},
      calls: ["showView"],
    },
  ] as const)("$name", async ({ connected, answers, calls }) => {
    const recorded = recordingHost(answers)

    expect(await presentView(recorded.host, URL, { connected })).toEqual({ kind: "presented" })
    expect(recorded.calls).toEqual(calls)
  })

  it.each([
    { name: "タブを前に出す", answers: { bringViewToFront: FAILED } },
    { name: "開く", answers: { showView: FAILED } },
    { name: "開いたタブを前に出す", answers: { bringToFront: FAILED } },
  ] as const)("$name のに失敗したら、その理由を返す", async ({ answers }) => {
    const { host } = recordingHost(answers)

    expect(await presentView(host, URL, { connected: true })).toEqual(FAILED)
  })
})
