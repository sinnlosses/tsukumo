import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"
import process from "node:process"

import { describe, expect, it } from "vitest"

import { prepareDevHome } from "../../../../src/server/checkout/adapter/dev-home.ts"
import { runSubprocessOrThrow } from "../../../fixture/subprocess.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const DEV_HOME_MODULE = new URL(
  "../../../../src/server/checkout/adapter/dev-home.ts",
  import.meta.url,
).href

const dir = useTempDir("dev-home")

function places(): { readonly baseHome: string; readonly home: string } {
  const baseHome = join(dir(), "base")
  return { baseHome, home: join(baseHome, "dev", "tsukumo-9") }
}

function put(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function filesUnder(root: string): readonly string[] {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1))
    .toSorted()
}

describe("prepareDevHome", () => {
  it("本体のホームから写すのは設定とキャラクターパックだけで、会話の記録は写さない", () => {
    const { baseHome, home } = places()
    put(join(baseHome, "state.json"), '{"character":"架空"}')
    put(join(baseHome, "characters", "架空", "character.json"), "{}")
    put(join(baseHome, "characters", "架空", "expression", "normal.webp"), "画像")
    put(join(baseHome, "chat-archive", "架空.jsonl"), "会話")
    put(join(baseHome, "session-pin", "架空.json"), "{}")
    put(join(baseHome, "user-plain-words.jsonl"), "会話")

    prepareDevHome({ baseHome, home })

    expect(filesUnder(home)).toEqual([
      "characters/架空/character.json",
      "characters/架空/expression/normal.webp",
      "state.json",
    ])
    expect(readFileSync(join(home, "state.json"), "utf8")).toBe('{"character":"架空"}')
  })

  it("persona.md は「覚えたこと」の節を除いて写す", () => {
    const { baseHome, home } = places()
    put(
      join(baseHome, "characters", "架空", "persona.md"),
      "# 架空の人格\n\n明るい。\n\n## 覚えたこと\n\n- 架空の思い出\n",
    )

    prepareDevHome({ baseHome, home })

    expect(readFileSync(join(home, "characters", "架空", "persona.md"), "utf8")).toBe(
      "# 架空の人格\n\n明るい。\n",
    )
  })

  it("symlink のパックは中身を写し、写し先に書いても元のパックは変わらない", () => {
    const { baseHome, home } = places()
    const source = join(dir(), "elsewhere")
    put(join(source, "character.json"), "元")
    mkdirSync(join(baseHome, "characters"), { recursive: true })
    symlinkSync(source, join(baseHome, "characters", "架空"))
    symlinkSync(join(dir(), "無い"), join(baseHome, "characters", "切れた"))

    prepareDevHome({ baseHome, home })
    writeFileSync(join(home, "characters", "架空", "character.json"), "写し先")

    expect(readFileSync(join(source, "character.json"), "utf8")).toBe("元")
  })

  it("すでにあるホームには何も写さない", () => {
    const { baseHome, home } = places()
    put(join(baseHome, "state.json"), "新しい設定")
    put(join(home, "state.json"), "開発用の設定")

    prepareDevHome({ baseHome, home })

    expect(readFileSync(join(home, "state.json"), "utf8")).toBe("開発用の設定")
  })

  it("同時に起動しても、写し終えたホームが1つだけ残る", async () => {
    const { baseHome, home } = places()
    put(join(baseHome, "state.json"), "{}")
    put(join(baseHome, "characters", "架空", "character.json"), "{}")
    const script = `import { prepareDevHome } from ${JSON.stringify(DEV_HOME_MODULE)}
prepareDevHome(${JSON.stringify({ baseHome, home })})`

    await Promise.all(
      Array.from({ length: 6 }, () =>
        runSubprocessOrThrow(process.execPath, ["--input-type=module", "-e", script]),
      ),
    )

    expect(readdirSync(dirname(home))).toEqual(["tsukumo-9"])
    expect(filesUnder(home)).toEqual(["characters/架空/character.json", "state.json"])
  })

  it("本体のホームに何も無くても空のホームを作り、作りかけを残さない", () => {
    const { baseHome, home } = places()

    prepareDevHome({ baseHome, home })

    expect(existsSync(home)).toBe(true)
    expect(readdirSync(dirname(home))).toEqual(["tsukumo-9"])
  })
})
