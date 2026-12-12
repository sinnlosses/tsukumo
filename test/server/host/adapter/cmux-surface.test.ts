import { describe, expect, it } from "vitest"

import {
  parseCmuxBrowserSurfaces,
  parseCmuxCallerPane,
  parseCmuxCreatedSurface,
  parseCmuxSurfacePresence,
  parseCmuxWorkspaceBrowserSurfaces,
} from "../../../../src/server/host/adapter/cmux-surface.ts"
import { parseJson } from "../../../../src/shared/utils/parse-json.ts"

describe("parseCmuxBrowserSurfaces", () => {
  it("入れ子を辿り、ref と url が文字列のブラウザのタブだけを採る", () => {
    const value = {
      windows: [
        {
          workspaces: [
            {
              panes: [
                {
                  surfaces: [
                    parseJson('{"ref":"surface:1","type":"terminal","url":null}'),
                    { ref: "surface:2", type: "browser", url: "http://127.0.0.1:7327/" },
                    { ref: "surface:3", type: "markdown", url: "http://127.0.0.1:7328/" },
                    { ref: 4, type: "browser", url: "http://127.0.0.1:7329/" },
                    parseJson('{"ref":"surface:5","type":"browser","url":null}'),
                    "文字列",
                  ],
                },
              ],
            },
          ],
        },
      ],
    }

    expect(parseCmuxBrowserSurfaces(value)).toEqual([
      { ref: "surface:2", url: "http://127.0.0.1:7327/" },
    ])
  })

  it("入れ子の途中が欠けた窓は捨て、ほかの窓は読む", () => {
    const value = {
      windows: [
        { workspaces: [{}] },
        { workspaces: [{ panes: [{ surfaces: "not-an-array" }] }] },
        {
          workspaces: [
            { panes: [{ surfaces: [{ ref: "surface:9", type: "browser", url: "http://a/" }] }] },
          ],
        },
      ],
    }

    expect(parseCmuxBrowserSurfaces(value)).toEqual([{ ref: "surface:9", url: "http://a/" }])
  })

  it("最上位が配列・windows が配列でない・値が崩れているときは空にする", () => {
    expect(parseCmuxBrowserSurfaces([])).toEqual([])
    expect(parseCmuxBrowserSurfaces({ windows: "x" })).toEqual([])
    expect(parseCmuxBrowserSurfaces(undefined)).toEqual([])
    expect(parseCmuxBrowserSurfaces("not-json")).toEqual([])
  })
})

describe("parseCmuxWorkspaceBrowserSurfaces", () => {
  it("ワークスペースが2つの tree から、ブラウザのタブをそれを持つワークスペースの ref つきで採る", () => {
    const value = {
      windows: [
        {
          workspaces: [
            {
              ref: "workspace:1",
              panes: [
                {
                  surfaces: [
                    { ref: "surface:1", type: "terminal" },
                    { ref: "surface:2", type: "browser", url: "http://127.0.0.1:7327/" },
                  ],
                },
              ],
            },
            {
              ref: "workspace:2",
              panes: [
                { surfaces: [{ ref: "surface:3", type: "terminal" }] },
                {
                  surfaces: [{ ref: "surface:4", type: "browser", url: "http://127.0.0.1:7328/" }],
                },
              ],
            },
          ],
        },
      ],
    }

    expect(parseCmuxWorkspaceBrowserSurfaces(value)).toEqual([
      { ref: "surface:2", url: "http://127.0.0.1:7327/", workspaceRef: "workspace:1" },
      { ref: "surface:4", url: "http://127.0.0.1:7328/", workspaceRef: "workspace:2" },
    ])
  })

  it("ref が文字列でないワークスペースの枝は捨て、ほかのワークスペースは読む", () => {
    const value = {
      windows: [
        {
          workspaces: [
            { panes: [{ surfaces: [{ ref: "surface:1", type: "browser", url: "http://a/" }] }] },
            {
              ref: 2,
              panes: [{ surfaces: [{ ref: "surface:2", type: "browser", url: "http://b/" }] }],
            },
            {
              ref: "workspace:3",
              panes: [{ surfaces: [{ ref: "surface:3", type: "browser", url: "http://c/" }] }],
            },
          ],
        },
      ],
    }

    expect(parseCmuxWorkspaceBrowserSurfaces(value)).toEqual([
      { ref: "surface:3", url: "http://c/", workspaceRef: "workspace:3" },
    ])
  })
})

describe("parseCmuxSurfacePresence", () => {
  function treeWith(surfaces: readonly unknown[]): unknown {
    return { windows: [{ workspaces: [{ panes: [{ surfaces }] }] }] }
  }

  it("同じ ref のブラウザのタブがあれば shown", () => {
    const value = treeWith([
      { ref: "surface:1", type: "terminal" },
      { ref: "surface:2", type: "browser", url: "http://127.0.0.1:7327/" },
    ])

    expect(parseCmuxSurfacePresence(value, "surface:2")).toEqual({ kind: "shown" })
  })

  it("url が null のブラウザのタブも、ブラウザでない型も、ref が同じなら shown", () => {
    const value = treeWith([
      parseJson('{"ref":"surface:5","type":"browser","url":null}'),
      { ref: "surface:6", type: "markdown" },
    ])

    expect(parseCmuxSurfacePresence(value, "surface:5")).toEqual({ kind: "shown" })
    expect(parseCmuxSurfacePresence(value, "surface:6")).toEqual({ kind: "shown" })
  })

  it("別の ref のタブしか無い・windows が空なら gone", () => {
    const value = treeWith([{ ref: "surface:3", type: "browser", url: "http://a/" }])

    expect(parseCmuxSurfacePresence(value, "surface:2")).toEqual({ kind: "gone" })
    expect(parseCmuxSurfacePresence({ windows: [] }, "surface:2")).toEqual({ kind: "gone" })
  })

  it("JSON として読めなかった値・windows の無いオブジェクトは failed", () => {
    const failed = { kind: "failed", reason: "タブ一覧を読めない" }

    expect(parseCmuxSurfacePresence(undefined, "surface:2")).toEqual(failed)
    expect(parseCmuxSurfacePresence({}, "surface:2")).toEqual(failed)
    expect(parseCmuxSurfacePresence({ windows: "x" }, "surface:2")).toEqual(failed)
  })
})

describe("parseCmuxCallerPane", () => {
  it("caller.pane_ref を取り出す", () => {
    expect(parseCmuxCallerPane({ caller: { pane_ref: "pane:1" } })).toEqual({ paneRef: "pane:1" })
  })

  it("caller が無い・pane_ref が文字列でない・最上位が配列のときは paneRef を持たない", () => {
    expect(parseCmuxCallerPane({})).toEqual({})
    expect(parseCmuxCallerPane({ caller: { pane_ref: 1 } })).toEqual({})
    expect(parseCmuxCallerPane({ caller: [] })).toEqual({})
    expect(parseCmuxCallerPane([])).toEqual({})
  })
})

describe("parseCmuxCreatedSurface", () => {
  it("surface_ref を取り出す", () => {
    expect(parseCmuxCreatedSurface({ surface_ref: "surface:7" })).toEqual({ ref: "surface:7" })
  })

  it("surface_ref が無い・文字列でない・最上位が配列のときは ref を持たない", () => {
    expect(parseCmuxCreatedSurface({})).toEqual({})
    expect(parseCmuxCreatedSurface({ surface_ref: 7 })).toEqual({})
    expect(parseCmuxCreatedSurface([])).toEqual({})
  })
})
