import { describe, expect, test } from "vitest"

import { type SceneLaunch, sourceOf } from "../../../../scripts/capture/lib/capture-source.ts"
import { CATALOG } from "../../../../scripts/capture/lib/catalog-entry.ts"
import {
  launchPlaceOf,
  sceneWorkspaceEntry,
} from "../../../../scripts/capture/lib/catalog-setup.ts"

describe("sourceOf", () => {
  test("URL だけなら URL を開く", () => {
    expect(sourceOf({ url: "http://x", laterScenes: [] })).toEqual({
      kind: "url",
      url: "http://x",
    })
  })

  test("場面の起動先は --cwd が無ければ決めずに残り、--session が無ければ同梱のファイルを読む", () => {
    expect(sourceOf({ scene: "report", laterScenes: [], untilStep: 3 })).toEqual({
      kind: "scene",
      scene: "report",
      laterScenes: [],
      until: 3,
      launch: { kind: "by-scene" },
      session: undefined,
    })
  })

  test("--cwd は場面の起動先に、--session は場面を読むファイルになる", () => {
    expect(
      sourceOf({
        scene: "report",
        laterScenes: ["question-multi"],
        cwd: "/scratch/a",
        session: "/scratch/s.json",
      }),
    ).toEqual({
      kind: "scene",
      scene: "report",
      laterScenes: ["question-multi"],
      until: undefined,
      launch: { kind: "given", cwd: "/scratch/a" },
      session: "/scratch/s.json",
    })
  })

  test("URL と --cwd / --session / --later-scene・場面と URL・場面の無い旗は読まない", () => {
    const url = "http://x"
    const laterScenes: readonly string[] = []
    expect(sourceOf({ url, laterScenes, cwd: "/a" })).toBeUndefined()
    expect(sourceOf({ url, laterScenes, session: "/s.json" })).toBeUndefined()
    expect(sourceOf({ url, laterScenes: ["report"] })).toBeUndefined()
    expect(sourceOf({ url, laterScenes, scene: "report" })).toBeUndefined()
    expect(sourceOf({ laterScenes, untilStep: 2 })).toBeUndefined()
    expect(sourceOf({ laterScenes, cwd: "/a" })).toBeUndefined()
    expect(sourceOf({ laterScenes, session: "/s.json" })).toBeUndefined()
    expect(sourceOf({ laterScenes: ["report"] })).toBeUndefined()
    expect(sourceOf({ laterScenes })).toBeUndefined()
  })
})

describe("sceneWorkspaceEntry", () => {
  test.each([
    ["report-before-after", "report-image"],
    ["a2ui-task-graph", "task-graph"],
  ])("件専用の作業場所を要る場面 %s は、その場面の %s の件を返す", (scene, kind) => {
    const entry = sceneWorkspaceEntry(scene, CATALOG)
    expect(entry?.scene).toBe(scene)
    expect(entry?.workspaceSetup.kind).toBe(kind)
  })

  test("要らない場面・知らない場面は undefined（作業ツリーで起こす）", () => {
    expect(sceneWorkspaceEntry("opening", CATALOG)).toBeUndefined()
    expect(sceneWorkspaceEntry("no-such-scene", CATALOG)).toBeUndefined()
  })

  test("演出の扱いは件の skipReveal に従う（打ち切る場面と、演出を撮る場面）", () => {
    expect(sceneWorkspaceEntry("report-before-after", CATALOG)?.skipReveal).toBe(true)
    expect(sceneWorkspaceEntry("question-preview-image", CATALOG)?.skipReveal).toBe(false)
  })

  test("起こす先は、--cwd があれば渡した先・無ければ件専用の作業場所・作業場所の要らない場面は作業ツリー", () => {
    const given: SceneLaunch = { kind: "given", cwd: "/scratch/a" }
    expect(launchPlaceOf(given, "report-before-after", CATALOG)).toEqual(given)
    expect(launchPlaceOf(given, "opening", CATALOG)).toEqual(given)
    const image = launchPlaceOf({ kind: "by-scene" }, "report-before-after", CATALOG)
    expect(image.kind).toBe("scene-workspace")
    expect(image.kind === "scene-workspace" && image.entry.scene).toBe("report-before-after")
    expect(launchPlaceOf({ kind: "by-scene" }, "opening", CATALOG)).toEqual({ kind: "repository" })
  })

  test("作業場所を要る件は、同じ場面の中で skipReveal が揃っている", () => {
    for (const entry of CATALOG.filter((item) => item.workspaceSetup.kind !== "repository")) {
      expect(sceneWorkspaceEntry(entry.scene, CATALOG)?.skipReveal).toBe(entry.skipReveal)
    }
  })
})
