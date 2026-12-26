import { chmodSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { runSubprocess } from "./fixture/subprocess.ts"
import { useTempDir } from "./fixture/temp-dir.ts"

const BIN_DIR = new URL("../bin/", import.meta.url).pathname
const BIN_FILES = ["tsukumo", "select-node.sh"] as const
const PACKAGE_JSON = new URL("../package.json", import.meta.url).pathname

const dir = useTempDir("bin-tsukumo")

/** 版を聞かれたら `version` を答え、それ以外で起こされたら `ran` と引数を出す偽の node と、それを使う bin/ の写しを置く。 */
function writeCheckout(version: string): { readonly bin: string; readonly path: string } {
  const root = dir()
  const bin = join(root, "bin")
  mkdirSync(bin, { recursive: true })
  mkdirSync(join(root, "fake"), { recursive: true })
  writeFileSync(join(root, "package.json"), JSON.stringify({ engines: { node: ">=26" } }))
  for (const name of BIN_FILES) {
    writeFileSync(join(bin, name), readFileSync(join(BIN_DIR, name), "utf8"))
    chmodSync(join(bin, name), 0o755)
  }
  const node = join(root, "fake", "node")
  writeFileSync(
    node,
    `#!/bin/sh\ncase "$*" in\n  *process.versions*) echo ${version} ;;\n  *engines*) echo '>=26' ;;\n  *) echo "ran $*" ;;\nesac\n`,
  )
  chmodSync(node, 0o755)
  // mise が PATH に無い環境にして、PATH の node へ落ちる経路で試す。
  return { bin, path: `${join(root, "fake")}:/usr/bin:/bin` }
}

describe("package.json の engines", () => {
  it("bin/tsukumo が読める >=<数> の形", () => {
    const parsed: unknown = JSON.parse(readFileSync(PACKAGE_JSON, "utf8"))

    expect(parsed).toMatchObject({ engines: { node: expect.stringMatching(/^>=\d+/) } })
  })
})

describe("bin/tsukumo", () => {
  it("下限より古い node なら案内を出して 1 で止まる", async () => {
    const { bin, path } = writeCheckout("24.1.0")

    const result = await runSubprocess(join(bin, "tsukumo"), [], { env: { PATH: path } })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain("tsukumo: node 24.1.0 が古い")
    expect(result.stdout).toBe("")
  })

  it("下限を満たす node なら、bin から起動したことを名乗ってから打った引数を渡す", async () => {
    const { bin, path } = writeCheckout("26.10.0")

    const result = await runSubprocess(join(bin, "tsukumo"), ["--stop"], { env: { PATH: path } })

    expect(result).toEqual({
      exitCode: 0,
      stdout: `ran ${realpathSync(dir())}/src/cli.ts --entry --stop\n`,
      stderr: "",
    })
  })
})
