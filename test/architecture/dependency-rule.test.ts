import { readdirSync } from "node:fs"
import { createRequire } from "node:module"

import { describe, expect, it } from "vitest"

import { buildFeatureEdgeTable, type EdgeRule } from "../../scripts/document/feature-edge-table.ts"
import { SERVER_FEATURES } from "./feature-graph.ts"
import { SRC_ROOT } from "./source-file.ts"

type Rule = EdgeRule & {
  readonly severity: string
  readonly from: { readonly path?: string }
  readonly to: { readonly path?: string; readonly pathNot?: string }
}

const FEATURE_RULE_PREFIX = "server-feature-edge:"

const config: { readonly forbidden: readonly Rule[] } = createRequire(import.meta.url)(
  "../../.dependency-cruiser.cjs",
)

const featureRules = config.forbidden.filter((rule) => rule.name.startsWith(FEATURE_RULE_PREFIX))

// 解決できた npm パッケージの `node_modules/.pnpm/…` の道と、解決できないパッケージの名前そのまま
// （`@orpc/*` は解決されず、名前が道になる）の両方。
const RESOLVED_ORPC_SERVER =
  "node_modules/.pnpm/@orpc+server@1.0.0/node_modules/@orpc/server/dist/index.mjs"

function pathPatternOf(name: string): RegExp {
  const pattern = config.forbidden.find((rule) => rule.name === name)?.to.path
  if (pattern === undefined) {
    throw new Error(`${name} の to.path が無い`)
  }
  return new RegExp(pattern)
}

function pathNotPatternOf(name: string): RegExp {
  const pattern = config.forbidden.find((rule) => rule.name === name)?.to.pathNot
  if (pattern === undefined) {
    throw new Error(`${name} の to.pathNot が無い`)
  }
  return new RegExp(pattern)
}

describe(".dependency-cruiser.cjs の規則", () => {
  it("規則が1本以上あり、全部が error で、名前が重ならない", () => {
    const names = config.forbidden.map((rule) => rule.name)

    expect(names.length).toBeGreaterThan(0)
    expect(config.forbidden.filter((rule) => rule.severity !== "error")).toEqual([])
    expect(new Set(names).size).toBe(names.length)
  })

  it("機能ごとの規則の機能は、SERVER_FEATURES と過不足なく一致する", () => {
    const ruleFeatures = featureRules.map((rule) => rule.name.slice(FEATURE_RULE_PREFIX.length))

    expect(ruleFeatures.toSorted()).toEqual([...SERVER_FEATURES].toSorted())
  })

  it("機能の規則が許す先は、SERVER_FEATURES の機能だけ", () => {
    const known = new Set<string>(SERVER_FEATURES)
    const allowedNames = buildFeatureEdgeTable(config.forbidden).rows.flatMap((cells) =>
      [...(cells[1] ?? "").matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? ""),
    )

    expect(allowedNames.filter((name) => !known.has(name))).toEqual([])
  })

  describe("子ディレクトリのエッジ (server-child-edge:)", () => {
    const CHILD_PREFIX = "server-child-edge:report/core/"
    const CORE = "src/server/report/core"
    const allChildRules = config.forbidden.filter((rule) =>
      rule.name.startsWith("server-child-edge:"),
    )
    const childRules = allChildRules.filter((rule) => rule.name.startsWith(CHILD_PREFIX))

    function edgeForbidden(rules: readonly Rule[], from: string, to: string): boolean {
      return rules.some(
        (rule) =>
          new RegExp(rule.from.path ?? "(?!)").test(from) &&
          new RegExp(rule.to.path ?? "(?!)").test(to) &&
          !new RegExp(rule.to.pathNot ?? "(?!)").test(to),
      )
    }

    it("逆向きの import を落とし、許すエッジと同じ子の中は通す", () => {
      const forbids = (from: string, to: string): boolean =>
        edgeForbidden(childRules, `${CORE}/${from}`, `${CORE}/${to}`)

      expect(forbids("rules/a.ts", "review/b.ts")).toBe(true)
      expect(forbids("review/a.ts", "usage/b.ts")).toBe(true)
      expect(forbids("image/a.ts", "usage/b.ts")).toBe(true)
      expect(forbids("prompt/a.ts", "rules/b.ts")).toBe(true)
      expect(forbids("review/a.ts", "rules/draft.ts")).toBe(false)
      expect(forbids("usage/a.ts", "image/b.ts")).toBe(false)
      expect(forbids("usage/a.ts", "rules/figure/diagram.ts")).toBe(false)
      expect(forbids("rules/block/a.ts", "rules/prose/b.ts")).toBe(false)
    })

    it.each([
      ["report/core", "server/report/core"],
      ["session-driver/core", "server/session-driver/core"],
      ["session-driver/adapter", "server/session-driver/adapter"],
      ["session/core", "server/session/core"],
      ["view-server/adapter", "server/view-server/adapter"],
      ["repository/adapter", "server/repository/adapter"],
      ["usage/core", "server/usage/core"],
      ["usage/adapter", "server/usage/adapter"],
      ["core", "server/core"],
      ["chat/core", "server/chat/core"],
    ])("%s/ の規則の子は実際のディレクトリと過不足なく一致する", (place, directory) => {
      const prefix = `server-child-edge:${place}/`
      const ruleChildren = allChildRules
        .filter((rule) => rule.name.startsWith(prefix))
        .map((rule) => rule.name.slice(prefix.length))
      const directories = readdirSync(`${SRC_ROOT}/${directory}`, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)

      expect(ruleChildren.toSorted()).toEqual(directories.toSorted())
    })

    // 各行は [from, to, 落とすか]。パスは `src/server/<dir>/` からの相対。
    it.each([
      {
        name: "session-driver/core/ の message/ と session/",
        dir: "session-driver/core",
        edges: [
          ["message/a.ts", "session-driver.ts", false],
          ["message/a.ts", "message/b.ts", false],
          ["message/a.ts", "other/b.ts", true],
          ["session/a.ts", "session-driver.ts", false],
          ["session/a.ts", "message/b.ts", false],
          ["message/a.ts", "session/b.ts", true],
          ["session/a.ts", "other/b.ts", true],
        ],
      },
      {
        name: "session/core/ の event/",
        dir: "session/core",
        edges: [
          ["event/a.ts", "session-manager-port.ts", false],
          ["event/a.ts", "event/b.ts", false],
          ["event/a.ts", "other/b.ts", true],
        ],
      },
      {
        name: "session-driver/adapter/ の sdk/ と fake/",
        dir: "session-driver/adapter",
        edges: [
          ["sdk/a.ts", "fake/b.ts", true],
          ["fake/a.ts", "sdk/b.ts", true],
          ["sdk/a.ts", "input-ledger-file.ts", false],
          ["fake/a.ts", "workflow-plugin.ts", false],
          ["sdk/a.ts", "sdk/b.ts", false],
        ],
      },
      {
        name: "view-server/adapter/ の build/ と rpc/",
        dir: "view-server/adapter",
        edges: [
          ["build/a.ts", "rpc/b.ts", true],
          ["rpc/a.ts", "build/b.ts", true],
          ["build/a.ts", "server-port.ts", false],
          ["rpc/a.ts", "server-port.ts", false],
          ["rpc/a.ts", "rpc/b.ts", false],
        ],
      },
      {
        name: "repository/adapter/ の task/ と beads/",
        dir: "repository/adapter",
        edges: [
          ["task/a.ts", "beads/b.ts", false],
          ["task/a.ts", "git.ts", false],
          ["beads/a.ts", "git.ts", false],
          ["beads/a.ts", "task/b.ts", true],
          ["task/a.ts", "other/b.ts", true],
        ],
      },
      {
        name: "usage/core/ の experience/ と review/",
        dir: "usage/core",
        edges: [
          ["experience/a.ts", "review/b.ts", true],
          ["review/a.ts", "experience/b.ts", true],
          ["experience/a.ts", "token-usage.ts", false],
          ["review/a.ts", "token-usage.ts", false],
          ["review/a.ts", "review/b.ts", false],
        ],
      },
      {
        name: "chat/core/ の consolidation → archive → memory",
        dir: "chat/core",
        edges: [
          ["memory/a.ts", "archive/b.ts", true],
          ["memory/a.ts", "consolidation/b.ts", true],
          ["archive/a.ts", "consolidation/b.ts", true],
          ["archive/a.ts", "memory/b.ts", false],
          ["consolidation/a.ts", "memory/b.ts", false],
          ["consolidation/a.ts", "archive/b.ts", false],
          ["consolidation/a.ts", "chat-command.ts", false],
          ["memory/a.ts", "memory/b.ts", false],
        ],
      },
    ] as const)("$name の import は向きを守って落とす・通す", ({ dir, edges }) => {
      const base = `src/server/${dir}`
      const actual = edges.map(([from, to]) =>
        edgeForbidden(allChildRules, `${base}/${from}`, `${base}/${to}`),
      )

      expect(actual).toEqual(edges.map(([, , forbidden]) => forbidden))
    })

    it("許す先は表の子だけ", () => {
      const children = new Set(childRules.map((rule) => rule.name.slice(CHILD_PREFIX.length)))
      const allowed = childRules.flatMap((rule) =>
        [...(rule.to.pathNot ?? "").matchAll(/\(\?:([^)]+)\)/g)].flatMap((match) =>
          (match[1] ?? "").split("|"),
        ),
      )

      expect(allowed.filter((name) => !children.has(name))).toEqual([])
    })
  })

  it("`@orpc/server` を読む規則は、解決できた道と解決できない名前の両方に当たる", () => {
    const pattern = pathPatternOf("orpc-server-reader")

    expect(pattern.test("@orpc/server")).toBe(true)
    expect(pattern.test(RESOLVED_ORPC_SERVER)).toBe(true)
    expect(pattern.test("@orpc/contract")).toBe(false)
    expect(pattern.test("@orpc/server-extra")).toBe(false)
  })

  it("Astryx を読む規則は、`@astryxdesign/*` と `@stylexjs/stylex` の名前と解決先に当たり、`@stylexjs/babel-plugin` には当たらない", () => {
    const pattern = pathPatternOf("astryx-reader")
    const resolved = (directory: string, name: string): string =>
      `node_modules/.pnpm/${directory}/node_modules/${name}/dist/index.js`

    expect(pattern.test("@astryxdesign/core")).toBe(true)
    expect(pattern.test("@stylexjs/stylex")).toBe(true)
    expect(
      pattern.test(resolved("@astryxdesign+core@0.7.11_react@19.3.1", "@astryxdesign/core")),
    ).toBe(true)
    expect(pattern.test(resolved("@stylexjs+stylex@0.19.1", "@stylexjs/stylex"))).toBe(true)
    expect(pattern.test(resolved("@stylexjs+babel-plugin@0.19.1", "@stylexjs/babel-plugin"))).toBe(
      false,
    )
  })

  it("shared の外部パッケージの規則は、解決できない名前も落とし、許した3つは通す", () => {
    const rule = config.forbidden.find((candidate) => candidate.name === "shared-packages")
    const target = new RegExp(rule?.to.path ?? "(?!)")
    const allowed = pathNotPatternOf("shared-packages")
    const forbids = (path: string): boolean => target.test(path) && !allowed.test(path)

    expect(forbids("left-pad-not-installed")).toBe(true)
    expect(forbids("@orpc/server")).toBe(true)
    expect(forbids("node_modules/.pnpm/ws@8.22.0/node_modules/ws/index.js")).toBe(true)
    expect(forbids("@orpc/contract")).toBe(false)
    expect(forbids("zod")).toBe(false)
    expect(forbids("node_modules/.pnpm/remeda@2.50.0/node_modules/remeda/dist/index.cjs")).toBe(
      false,
    )
    expect(forbids("src/shared/a.ts")).toBe(false)
  })

  it("型宣言（src/types/*.d.ts）から src の中への import を落とす規則がある", () => {
    const rule = config.forbidden.find((candidate) => candidate.name === "layer-ambient")

    expect(rule).toBeDefined()
  })
})
