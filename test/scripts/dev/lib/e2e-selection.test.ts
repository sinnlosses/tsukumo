import { existsSync, readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { describe, expect, test } from "vitest"

import { planE2eRun } from "../../../../scripts/dev/lib/e2e-selection-repository.ts"
import {
  describeE2eSelection,
  type E2eSelectionSource,
  selectE2eFiles,
} from "../../../../scripts/dev/lib/e2e-selection.ts"
import { E2E_REGION_ROOTS, readWatchedRegions } from "../../../../scripts/dev/lib/e2e-watch.ts"
import { REPOSITORY_SCAN_TIMEOUT_MS } from "../../../fixture/repository-scan-timeout.ts"

const ROOT = fileURLToPath(new URL("../../../..", import.meta.url))

const CHAT = "test/e2e/chat.test.ts"
const PAGE = "test/e2e/page.test.ts"
const REPORT = "test/e2e/report.test.ts"

const SOURCE = {
  graph: new Map([
    ["src/cli.ts", ["src/server/main.ts"]],
    ["src/server/main.ts", ["src/shared/frame.ts"]],
    ["src/browser/app.tsx", ["src/browser/main-view.tsx", "src/browser/chat-view.tsx"]],
    ["src/browser/main-view.tsx", ["src/browser/turn.tsx", "src/browser/button.tsx"]],
    ["src/browser/chat-view.tsx", ["src/browser/button.tsx"]],
    [REPORT, ["test/e2e/room-fixture.ts", "test/e2e/task-room.ts"]],
    [CHAT, ["test/e2e/room-fixture.ts"]],
    [PAGE, ["test/e2e/room-fixture.ts"]],
    ["test/e2e/room-fixture.ts", ["scripts/shared/fake-process.ts"]],
  ]),
  openFiles: new Set<string>(),
  allPaths: new Set<string>(),
  sources: new Map([
    [REPORT, 'run.open({ scenario: "report-blocks" })'],
    [CHAT, 'run.open({ scenario: "chat-history" })'],
    [PAGE, "run.open({ scenario: `page-${viewport}` })"],
  ]),
  e2eFiles: [CHAT, PAGE, REPORT],
  regionRoots: { main: ["src/browser/main-view.tsx"], chat: ["src/browser/chat-view.tsx"] },
  watchedRegions: { [CHAT]: ["chat"], [PAGE]: "every", [REPORT]: ["main"] },
} satisfies E2eSelectionSource

function select(...changedPaths: string[]) {
  return selectE2eFiles(changedPaths, SOURCE)
}

describe("selectE2eFiles が選ぶファイル", () => {
  test("ブラウザだけが読むファイルは、届く領域を見る E2E とどの領域も見る E2E を選ぶ", () => {
    expect(select("src/browser/turn.tsx")).toEqual({ kind: "files", files: [PAGE, REPORT] })
    expect(select("src/browser/button.tsx")).toEqual({ kind: "files", files: [CHAT, PAGE, REPORT] })
  })

  test("E2E ファイルはそれ自身を選ぶ", () => {
    expect(select(CHAT)).toEqual({ kind: "files", files: [CHAT] })
  })

  test("期待値は、場面の名前かその頭のテンプレートを持つ E2E を選ぶ", () => {
    expect(select("test/e2e/expected/report-blocks.dom.json")).toEqual({
      kind: "files",
      files: [REPORT],
    })
    expect(select("test/e2e/expected/page-wide.messages.json")).toEqual({
      kind: "files",
      files: [PAGE],
    })
  })

  test("E2E の足場の側のファイルは、import で届く元の E2E を選ぶ", () => {
    expect(select("test/e2e/task-room.ts")).toEqual({ kind: "files", files: [REPORT] })
    expect(select("scripts/shared/fake-process.ts")).toEqual({
      kind: "files",
      files: [CHAT, PAGE, REPORT],
    })
  })

  test("文書・単体テスト・E2E から届かない scripts は選ばない", () => {
    expect(
      select(
        "README.md",
        ".tw/task/sample.md",
        "test/scripts/sample.test.ts",
        "scripts/dev/check.ts",
      ),
    ).toEqual({ kind: "files", files: [] })
  })

  test("複数の変更は選んだファイルを合わせる", () => {
    expect(select(CHAT, "test/e2e/task-room.ts")).toEqual({ kind: "files", files: [CHAT, REPORT] })
  })
})

describe("selectE2eFiles が全件に倒す変更", () => {
  test.each([
    ["package.json", "E2E の足場"],
    ["playwright.config.ts", "E2E の足場"],
    ["scripts/dev/build-ui.ts", "E2E の足場"],
    ["src/shared/frame.ts", "サーバが読むファイル"],
    ["src/browser/app.tsx", "どの領域の根からも届かないファイル"],
    ["test/e2e/expected/unknown.dom.json", "持ち主の E2E が見つからない期待値"],
    ["fixture/fake-session/index.json", "E2E が実行時に読みうるファイル"],
    ["bin/tsukumo", "選べないパス"],
  ])("%s（%s）", (path, reason) => {
    expect(select(path)).toEqual({ kind: "all", path, reason })
  })

  test("選べるファイルと混ざっていても、1件あれば全件", () => {
    expect(select(CHAT, "package.json")).toEqual({
      kind: "all",
      path: "package.json",
      reason: "E2E の足場",
    })
  })
})

describe("読み方を決められないファイルがあるとき", () => {
  test("open のファイルに届く変更は、全 E2E に及ぶ", () => {
    const open = {
      ...SOURCE,
      openFiles: new Set(["test/e2e/room-fixture.ts"]),
      allPaths: new Set(["scripts/shared/unrelated.ts", "test/e2e/other.ts"]),
    }

    expect(select("scripts/shared/unrelated.ts")).toEqual({ kind: "files", files: [] })
    expect(selectE2eFiles(["scripts/shared/unrelated.ts"], open)).toEqual({
      kind: "files",
      files: [CHAT, PAGE, REPORT],
    })
  })

  test("期待値の持ち主は、場面を決められない書き方の E2E も含む", () => {
    const source = {
      ...SOURCE,
      sources: new Map([...SOURCE.sources, [CHAT, "run.open({ scenario: name + suffix })"]]),
    }

    expect(selectE2eFiles(["test/e2e/expected/report-blocks.dom.json"], source)).toEqual({
      kind: "files",
      files: [CHAT, REPORT],
    })
  })

  test("組み立てた名前を渡す E2E は、同じ文字列をたまたま持つ別の E2E があっても持ち主に残る", () => {
    const source = {
      ...SOURCE,
      sources: new Map([
        [CHAT, 'const s = "report-" + kind\nrun.open({ scenario: s })'],
        [REPORT, 'run.open({ scenario: "report-blocks" })'],
      ]),
    }

    expect(selectE2eFiles(["test/e2e/expected/report-blocks.dom.json"], source)).toEqual({
      kind: "files",
      files: [CHAT, REPORT],
    })
  })

  test("どの E2E の場面にも当たらない期待値は全件", () => {
    expect(select("test/e2e/expected/nobody.dom.json")).toEqual({
      kind: "all",
      path: "test/e2e/expected/nobody.dom.json",
      reason: "持ち主の E2E が見つからない期待値",
    })
  })
})

describe("describeE2eSelection", () => {
  test("選んだファイル・全件の理由・省くことを1行で言う", () => {
    expect(describeE2eSelection({ kind: "files", files: [CHAT, PAGE] }, 3)).toBe(
      "E2E: 変えたファイルから 2/3 ファイルを選んだ（chat・page）",
    )
    expect(describeE2eSelection({ kind: "files", files: [CHAT, PAGE, REPORT] }, 3)).toBe(
      "E2E: 変えたファイルから全 3 ファイルを選んだ",
    )
    expect(describeE2eSelection({ kind: "files", files: [] }, 3)).toBe(
      "E2E: 変えたファイルから選ぶものが無いので省く",
    )
    expect(
      describeE2eSelection({ kind: "all", path: "package.json", reason: "E2E の足場" }, 3),
    ).toBe("E2E: 全件（3 ファイル）を流す（package.json: E2E の足場）")
  })
})

describe("見張る領域の宣言", () => {
  const declaring = (initializer: string) =>
    `import { test } from "./room-fixture.ts"\n\nexport const WATCHED_REGIONS = ${initializer}\n\ntest("場面", () => {})\n`

  test.each([
    '["main", "dispatch"]',
    '["main", "dispatch"] as const',
    '["main", "dispatch"] as const satisfies readonly E2eRegion[]',
    '(["main", "dispatch"])',
  ])("既知の領域名の配列 %s は、その配列", (initializer) => {
    expect(readWatchedRegions(declaring(initializer))).toEqual(["main", "dispatch"])
  })

  test.each([
    ['"every"', "文字列 every"],
    ['"every" as const', "as const の付いた every"],
    ['["main", "nowhere"]', "未知の領域名が混じる"],
    ['["main", region]', "文字列リテラルでない要素"],
    ['["main", ...regions]', "展開"],
    ['["main", , "chat"]', "穴"],
    ["[]", "空配列"],
  ])("%s（%s）は全領域の印", (initializer) => {
    expect(readWatchedRegions(declaring(initializer))).toBe("every")
  })

  test.each([
    ['import { test } from "./room-fixture.ts"\n\ntest("場面", () => {})\n', "宣言なし"],
    ['const WATCHED_REGIONS = ["main"]\n', "export の無い const"],
    ['export let WATCHED_REGIONS = ["main"]\n', "const でない宣言"],
    ['test("場面", () => {\n  const WATCHED_REGIONS = ["main"]\n})\n', "トップレベルの外"],
    ['export const WATCHED_REGIONS = ["main"\n', "構文木が読めない"],
  ])("宣言として読めない本文（%#: %s）は全領域の印", (source) => {
    expect(readWatchedRegions(source)).toBe("every")
  })

  test("3つの領域の宣言を、1つも欠かさずに読む", () => {
    const declared = ["main", "chat", "sidebar"]
    const read = readWatchedRegions(declaring(JSON.stringify(declared)))

    expect(read).toEqual(declared)
  })

  test("宣言の無い E2E ファイルは、どの領域の変更でも選ばれる", () => {
    const sources = new Map([
      [CHAT, declaring('["chat"]')],
      [PAGE, 'import { test } from "./room-fixture.ts"\n'],
      [REPORT, declaring('["main"]')],
    ])
    const source = {
      ...SOURCE,
      sources,
      watchedRegions: Object.fromEntries(
        SOURCE.e2eFiles.map((file) => [file, readWatchedRegions(sources.get(file) ?? "")]),
      ),
    }

    expect(selectE2eFiles(["src/browser/chat-view.tsx"], source)).toEqual({
      kind: "files",
      files: [CHAT, PAGE],
    })
    expect(selectE2eFiles(["src/browser/turn.tsx"], source)).toEqual({
      kind: "files",
      files: [PAGE, REPORT],
    })
  })
})

describe("領域の根と宣言", () => {
  test("test/e2e/*.test.ts の宣言が、どれも領域の根の領域か全領域の印を指す", () => {
    const misread = readdirSync(`${ROOT}test/e2e`)
      .filter((name) => name.endsWith(".test.ts"))
      .map((name) => [`test/e2e/${name}`, readFileSync(`${ROOT}test/e2e/${name}`, "utf8")] as const)
      .filter(([, source]) => /\bWATCHED_REGIONS\b/.test(source))
      .filter(([, source]) => readWatchedRegions(source) === "every")
      .filter(([, source]) => !/^export const WATCHED_REGIONS = "every"( as const)?$/m.test(source))
      .map(([file]) => file)

    expect(misread).toEqual([])
  })

  test(
    "dispatch の部品だけを変えると、その部品を読む run-setting の E2E を選ぶ",
    { timeout: REPOSITORY_SCAN_TIMEOUT_MS },
    () => {
      const plan = planE2eRun(
        ROOT,
        [
          "src/browser/components/page/conversation/components/dispatch/presentational-composer.tsx",
        ],
        false,
      )

      expect(plan).toMatchObject({
        kind: "run",
        args: expect.arrayContaining(["test/e2e/run-setting.test.ts"]),
      })
    },
  )

  test("領域の根の部品ファイルがどれも在る", () => {
    const missing = Object.values(E2E_REGION_ROOTS)
      .flat()
      .filter((path) => !existsSync(`${ROOT}${path}`))

    expect(missing).toEqual([])
  })
})
