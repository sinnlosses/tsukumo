// `pnpm run check` が重いフェーズ（typecheck・lint・test:e2e）を省いてよいかの判定と、
// その材料になる「変えたファイル」の集め方を検証する。

import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { describe, expect, test } from "vitest"

import { collectChangedPaths } from "../../../scripts/dev/lib/changed-path-repository.ts"
import {
  DOCUMENT_CHECK_TEST_PATHS,
  e2eStage,
  groupStagesByLock,
  planStages,
} from "../../../scripts/dev/lib/check-stage.ts"
import { isDocumentOnlyChange, isDocumentPath } from "../../../scripts/dev/lib/document-change.ts"
import { runSubprocessOrThrow } from "../../fixture/subprocess.ts"

describe("isDocumentPath", () => {
  test.each([
    ["docs/ 配下の .md", "docs/requirements.md", true],
    [".tw/ 配下の .md", ".tw/task/sample.md", true],
    ["直下の README.md", "README.md", true],
    ["直下の AGENTS.md", "AGENTS.md", true],
    [
      "src/ 配下の .md（同梱パックの persona.md など）",
      "src/server/character/adapter/pack/persona.md",
      false,
    ],
    ["docs/ 配下でも .md でないもの", "docs/screenshot.png", false],
    [".tw/ 配下でも .md でないもの", ".tw/config.toml", false],
    ["ディレクトリの下の README.md は直下扱いしない", "src/README.md", false],
  ])("%s", (_name, path, expected) => {
    expect(isDocumentPath(path)).toBe(expected)
  })
})

describe("isDocumentOnlyChange", () => {
  test.each([
    ["文書だけの変更なら true", ["docs/requirements.md", ".tw/task/sample.md"], true],
    ["文書とコードが混ざっていれば false", ["docs/requirements.md", "src/cli.ts"], false],
    ["変えたファイルが1件も無ければ false（全フェーズを走らせる）", [], false],
  ])("%s", (_name, paths, expected) => {
    expect(isDocumentOnlyChange(paths)).toBe(expected)
  })
})

describe("E2E の bail", () => {
  test("check の E2E のフェーズは bail を持ち、渡したファイルを前に置く", () => {
    expect(e2eStage([]).args).toEqual(["--max-failures=3"])
    expect(e2eStage(["test/e2e/a.test.ts"]).args).toEqual([
      "test/e2e/a.test.ts",
      "--max-failures=3",
    ])
  })
})

describe("planStages", () => {
  const chosenStage = { name: "test:e2e", args: [], heavy: true, loadsTypeProgram: false }
  const choose = () => [chosenStage]

  test("文書だけの変更は E2E を選ばず、format:check・token-limit と文書の検査だけ", () => {
    const plan = planStages(
      ["docs/workflow.md", "AGENTS.md"],
      () => {
        throw new Error("E2E は選ばない")
      },
      false,
    )
    expect(plan.stages).toEqual([
      { name: "format:check", args: [], heavy: false, loadsTypeProgram: false },
      { name: "token-limit", args: [], heavy: false, loadsTypeProgram: false },
      {
        name: "test:document",
        args: DOCUMENT_CHECK_TEST_PATHS,
        heavy: false,
        loadsTypeProgram: false,
      },
    ])
    expect(DOCUMENT_CHECK_TEST_PATHS).toEqual(["test/document/", "test/scripts/document/"])
  })

  test("変えたファイルが空なら architecture-map・token-limit を含む7フェーズすべて", () => {
    expect(planStages([], choose, false).stages.map((stage) => stage.name)).toEqual([
      "typecheck",
      "lint",
      "architecture-map",
      "format:check",
      "token-limit",
      "test",
      "test:e2e",
    ])
  })

  function unitStage(plan: ReturnType<typeof planStages>) {
    return plan.stages.find((stage) => stage.name === "test")
  }

  test("--full なら変えたファイルがあっても単体は全件", () => {
    const plan = planStages(["src/cli.ts"], choose, true)
    expect(unitStage(plan)?.args).toEqual([])
    expect(plan.notice).toBe("")
  })

  test("変えたファイルが src・test・scripts にあれば、それらに関連する単体だけ", () => {
    const plan = planStages(["src/cli.ts", "docs/workflow.md", "test/cli.test.ts"], choose, false)
    expect(unitStage(plan)?.args).toEqual(["--related", "src/cli.ts", "test/cli.test.ts"])
    expect(plan.notice).toBe("単体は変えたファイルに関連するものだけ")
  })

  test("設定だけの変更は単体を全件に戻す", () => {
    const plan = planStages(["package.json", "vitest.config.ts"], choose, false)
    expect(unitStage(plan)?.args).toEqual([])
    expect(plan.notice).toBe("")
  })

  test("準備のファイルは forceRerunTriggers に全部入っている", async () => {
    const { default: config } = await import("../../../vitest.config.ts")
    const vitestOptions = config.test
    const setupFiles = [
      ...(vitestOptions?.globalSetup ?? []),
      ...(vitestOptions?.projects ?? []).flatMap((project) =>
        typeof project === "object" && "test" in project ? (project.test?.setupFiles ?? []) : [],
      ),
    ]
    expect(setupFiles.length).toBeGreaterThan(0)
    for (const file of setupFiles) {
      expect(vitestOptions?.forceRerunTriggers).toContain(`**/${String(file).replace("./", "")}`)
    }
  })

  test("並べて走らせる重いフェーズは、文書だけの変更には無く、通常の組み立てにはある", () => {
    const documentOnly = planStages(["docs/history/decision.md"], choose, false)
    const regular = planStages(["src/cli.ts"], choose, false)
    expect(documentOnly.stages.some((stage) => stage.heavy)).toBe(false)
    expect(regular.stages.filter((stage) => stage.heavy).map((stage) => stage.name)).toEqual([
      "test",
      "test:e2e",
    ])
  })

  test("文書の検査のディレクトリが実在し、中にテストがある", () => {
    for (const directory of DOCUMENT_CHECK_TEST_PATHS) {
      expect(existsSync(directory)).toBe(true)
      expect(readdirSync(directory).some((name) => name.endsWith(".test.ts"))).toBe(true)
    }
  })
})

describe("groupStagesByLock", () => {
  const fullStages = planStages([], () => [e2eStage([])], false).stages

  function names(stages: readonly { readonly name: string }[]) {
    return stages.map((stage) => stage.name)
  }

  function groupNames(groups: readonly (readonly { readonly name: string }[])[]) {
    return groups.map(names)
  }

  test("錠の側は型のプログラムを読む typecheck・lint の組と重いフェーズに分かれ、ほかは1フェーズずつ錠を待たない側", () => {
    const { locked, free } = groupStagesByLock(fullStages)
    expect(names(locked.typeProgram)).toEqual(["typecheck", "lint"])
    expect(names(locked.heavy)).toEqual(["test", "test:e2e"])
    expect(groupNames(free)).toEqual([["architecture-map"], ["format:check"], ["token-limit"]])
  })

  test("型のプログラムを読むフェーズが lint だけなら、型の組は lint だけ", () => {
    const { locked } = groupStagesByLock(fullStages.slice(1))
    expect(names(locked.typeProgram)).toEqual(["lint"])
    expect(names(locked.heavy)).toEqual(["test", "test:e2e"])
  })

  test("離れて並んだ型のフェーズは型の組にこの順で集まり、全部を平らに戻すと入力のフェーズが欠けず重ならない", () => {
    const scattered = [
      ...fullStages.filter((stage) => stage.name !== "lint"),
      ...fullStages.filter((stage) => stage.name === "lint"),
    ]
    const { locked, free } = groupStagesByLock(scattered)
    expect(names(locked.typeProgram)).toEqual(["typecheck", "lint"])
    const flattened = [...locked.typeProgram, ...locked.heavy, ...free.flat()]
    expect(flattened).toHaveLength(scattered.length)
    expect(flattened.map((stage) => stage.name).toSorted()).toEqual(
      scattered.map((stage) => stage.name).toSorted(),
    )
  })

  test("文書だけの変更は錠を取らない", () => {
    const documentStages = planStages(
      ["docs/workflow.md"],
      () => {
        throw new Error("E2E は選ばない")
      },
      false,
    ).stages
    const { locked, free } = groupStagesByLock(documentStages)
    expect(locked).toEqual({ typeProgram: [], heavy: [] })
    expect(groupNames(free)).toEqual([["format:check"], ["token-limit"], ["test:document"]])
  })
})

// 一時リポジトリで git を何回も走らせるので、`pnpm run check` の並列の負荷で既定の 5000ms を
// 超えることがある。
const GIT_LOAD_TIMEOUT_MS = 20_000

describe("collectChangedPaths", { timeout: GIT_LOAD_TIMEOUT_MS }, () => {
  async function git(root: string, ...args: string[]): Promise<void> {
    await runSubprocessOrThrow("git", args, { cwd: root })
  }

  function write(root: string, path: string, content: string): void {
    mkdirSync(join(root, dirname(path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }

  async function withRepository(run: (root: string) => Promise<void>): Promise<void> {
    const root = mkdtempSync(join(tmpdir(), "check-plan-"))
    try {
      await git(root, "init", "--quiet", "--initial-branch=trunk")
      await git(root, "config", "user.email", "test@example.com")
      await git(root, "config", "user.name", "test")
      write(root, "README.md", "readme\n")
      write(root, ".gitignore", "ignored/\n")
      await git(root, "add", ".")
      await git(root, "commit", "--quiet", "-m", "base")
      await git(root, "switch", "--quiet", "-c", "work")
      await run(root)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }

  test("コミット済み・未コミット・未追跡を合わせ、.gitignore の対象は除く", async () => {
    await withRepository(async (root) => {
      write(root, join("docs", "committed.md"), "a\n")
      await git(root, "add", ".")
      await git(root, "commit", "--quiet", "-m", "docs")
      write(root, "README.md", "changed\n")
      write(root, "src/untracked.ts", "export {}\n")
      write(root, "ignored/build.js", "x\n")

      expect(collectChangedPaths(root, "trunk").toSorted()).toEqual([
        "README.md",
        join("docs", "committed.md"),
        "src/untracked.ts",
      ])
    })
  })

  test("主ブランチへ送ったあと（マージベースが主ブランチの先端）でも、枝のコミットの差分を拾う", async () => {
    await withRepository(async (root) => {
      write(root, ".tw/task/sample.md", "a\n")
      await git(root, "add", ".")
      await git(root, "commit", "--quiet", "-m", "task")
      await git(root, "switch", "--quiet", "trunk")
      write(root, join("docs", "other.md"), "b\n")
      await git(root, "add", ".")
      await git(root, "commit", "--quiet", "-m", "other")
      await git(root, "switch", "--quiet", "work")
      await git(root, "rebase", "--quiet", "trunk")

      expect(collectChangedPaths(root, "trunk")).toEqual([".tw/task/sample.md"])
    })
  })
})
