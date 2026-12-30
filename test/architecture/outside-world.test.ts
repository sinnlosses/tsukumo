import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import {
  arrayField,
  descendants,
  objectField,
  stringField,
  type AstNode,
} from "../../scripts/dev/lib/ast-node.ts"
import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { TSUKUMO_HOME_PLACES } from "../../src/server/adapter/tsukumo-home.ts"
import {
  importSpecifiers,
  listSourceFiles,
  parseSourceProgram,
  readSourceFile,
  SRC_ROOT,
} from "./source-file.ts"

// ここから、`.oxlintrc.json` の `no-restricted-*` では表せない検査。

// `node:child_process` を起こすのはホスト（cmux・既定のブラウザ）・ビルド（vite build）・`git` を起こす1つの口
// （`main` の上のタスク一覧・成果の集計・git 管理下のファイルの列挙のどれもがここを使う）・
// `bd` を起こす1つの口（Beads 方式のタスク一覧と成果の集計）・常駐のサーバを切り離して
// 起動する口・取り込んだワークフローの `bin/tw` の hook のサブコマンド（`ask-guard`・`lap-hook`）を起こす関数・
// ワークフローの設定コマンド（`tw config`）を起こす関数・着手中のタスクを読む `tw status --claims` を起こす関数・
// Bash の出力を縮める `rtk rewrite` を起こす関数の9つの境界に閉じ込める（docs/architecture/overview-and-layer.md「1ファイル = 1つの境界」）。
// そのうち `cmux` コマンドを起こすのは cmux-host.ts だけ、`open` コマンドを起こすのは browser-host.ts だけ。
// `execFile("cmux", …)` のような呼び出しは必ずコマンド名の文字列リテラル "cmux" を伴うので、その字面で探す。
// ファイル名やバッククォートで囲んだ日本語の説明文はクォートされた文字列リテラルではないので拾わない。
describe("子プロセスを起こす箇所", () => {
  it("`cmux` コマンドを呼ぶのは cmux-host.ts だけ、`open` コマンドを呼ぶのは browser-host.ts だけ", () => {
    const spawning = listSourceFiles(SRC_ROOT).filter((relPath) =>
      importSpecifiers(readSourceFile(relPath)).some(
        (specifier) => specifier === "node:child_process" || specifier === "child_process",
      ),
    )

    expect(
      spawning.filter((relPath) => /OPEN_COMMAND\s*=\s*["']open["']/.test(readSourceFile(relPath))),
    ).toEqual(["server/host/adapter/browser-host.ts"])
    expect(spawning.filter((relPath) => /["']cmux["']/.test(readSourceFile(relPath)))).toEqual([
      "server/host/adapter/cmux-host.ts",
    ])
  })
})

/** `AGENTS.md` の承認の規則の正典。起こしてよい外部コマンドの一覧で、足すときはユーザーの承認を得る。 */
const ALLOWED_COMMANDS = [
  "cmux",
  "open",
  "bd",
  "dolt",
  "gh",
  "python3",
  "rtk",
  "git",
  "pnpm",
  "node",
  "tw",
  "claude",
  "caffeinate",
  "sysctl",
  "osascript",
] as const

/**
 * 利用者の承認待ちの既存の依存。承認されたら `ALLOWED_COMMANDS` へ移す。
 * 新しい名前をここへ足してはならない。
 */
const UNAPPROVED_EXISTING_COMMANDS = ["lsof", "ps"] as const

/**
 * 第1引数が文字列リテラルにも同じファイルの最上位 `const` にも解けない呼び出しがあるファイルと、
 * その呼び出しが実際に起こすコマンド（ラッパー関数の先まで追った実体）。
 */
const DYNAMIC_COMMAND_SITES = [
  {
    file: "src/server/session-driver/adapter/sdk/sdk-workflow-tw.ts",
    commands: ["tw"],
    reason: "取り込んだ `bin/tw` の絶対パス",
  },
  {
    file: "src/server/workflow-setting/adapter/tw-config.ts",
    commands: ["tw"],
    reason: "設定から受ける `tw` のパスか名前",
  },
  {
    file: "src/server/task-intake/adapter/tw-draft-registration.ts",
    commands: ["tw"],
    reason: "取り込んだ `bin/tw` の絶対パス（疑似セッションでは `TSUKUMO_TW` の差し替え）",
  },
  {
    file: "src/server/usage/adapter/tw-claim-list.ts",
    commands: ["tw"],
    reason: "設定から受ける `tw` のパスか名前",
  },
  {
    file: "src/server/worktree/adapter/command-run.ts",
    commands: ["git", "pnpm", "tw", "osascript"],
    reason:
      "作業ツリーの読みと操作が打つ git（fetch・worktree add・worktree remove・branch -d・merge-base）・pnpm（install）と、設定から受ける `tw` のパスか名前と、フォルダを選ぶダイアログの osascript。コマンド名を受ける1つの起こし手から起こす",
  },
  {
    file: "src/server/resident/adapter/resident-launch.ts",
    commands: ["node"],
    reason:
      "自分を動かしている node の実行ファイル（`process.execPath`）で、自分のチェックアウトの `src/cli.ts` を常駐のサーバとして起こす",
  },
  {
    file: "scripts/shared/port-listener.ts",
    commands: ["lsof", "ps"],
    reason: "ラッパー関数 `run` の中。呼ぶ側のリテラルは `run` の呼び出しとして別に照らす",
  },
] satisfies readonly { file: string; commands: readonly string[]; reason: string }[]

/** 第1引数にコマンド名を取る自前のラッパー関数。呼び出しの第1引数を `execFile` と同じに照らす。 */
const SPAWN_WRAPPERS = [{ file: "scripts/shared/port-listener.ts", name: "run" }] as const

const SPAWN_FUNCTIONS = new Set([
  "execFile",
  "execFileSync",
  "spawn",
  "spawnSync",
  "exec",
  "execSync",
  "fork",
])

describe("起こす外部コマンドの一覧", () => {
  const files = [
    ...listSourceFiles(SRC_ROOT).map((relPath) => ({
      file: `src/${relPath}`,
      content: readSourceFile(relPath),
    })),
    ...listSourceFiles(`${REPOSITORY_ROOT}/scripts`, `${REPOSITORY_ROOT}/scripts`, [".ts"]).map(
      (relPath) => ({
        file: `scripts/${relPath}`,
        content: readFileSync(`${REPOSITORY_ROOT}/scripts/${relPath}`, "utf8"),
      }),
    ),
  ].map(({ file, content }) => ({ file, use: spawnUse(file, content) }))
  const knownCommands: readonly string[] = [...ALLOWED_COMMANDS, ...UNAPPROVED_EXISTING_COMMANDS]

  it("文字列で決まる第1引数は `ALLOWED_COMMANDS` か `UNAPPROVED_EXISTING_COMMANDS` にある", () => {
    const outside = files.flatMap(({ file, use }) =>
      use.commands
        .filter((command) => command !== undefined && !knownCommands.includes(command))
        .map((command) => `${file}: ${command}`),
    )

    expect(outside).toEqual([])
  })

  it("第1引数が静的に決まらない呼び出しがあるファイルは `DYNAMIC_COMMAND_SITES` と過不足なく一致する", () => {
    const found = files
      .filter(({ use }) => use.commands.includes(undefined))
      .map(({ file }) => file)

    expect(found.toSorted()).toEqual(DYNAMIC_COMMAND_SITES.map((site) => site.file).toSorted())
  })

  it("`DYNAMIC_COMMAND_SITES` の `commands` は `ALLOWED_COMMANDS` か `UNAPPROVED_EXISTING_COMMANDS` にある", () => {
    const outside = DYNAMIC_COMMAND_SITES.flatMap((site) =>
      site.commands.filter((command) => !knownCommands.includes(command)),
    )

    expect(outside).toEqual([])
  })

  it("リテラル・最上位 const は名前を返し、それ以外は `undefined` にする", () => {
    const head = 'import { execFile } from "node:child_process"\nconst C = "cmux"\n'
    const commandsOf = (content: string) => spawnUse("src/a.ts", content).commands

    expect(commandsOf(`${head}execFile("git", [])`)).toEqual(["git"])
    expect(commandsOf(`${head}execFile(C, [])`)).toEqual(["cmux"])
    expect(commandsOf(`${head}execFile(path, [])`)).toEqual([undefined])
    expect(commandsOf(`${head}function f() { const D = "git"; execFile(D, []) }`)).toEqual([
      undefined,
    ])
    expect(commandsOf('const a = 1\nexecFile("git")')).toEqual([])
  })

  it("別名・promisify・名前空間の import も拾う", () => {
    const from = 'from "node:child_process"\n'

    expect(spawnUse("src/a.ts", `import { spawn as run } ${from}run("git")`).commands).toEqual([
      "git",
    ])
    expect(
      spawnUse("src/a.ts", `import { execFile } ${from}const x = promisify(execFile)\nx("git")`)
        .commands,
    ).toEqual(["git"])
  })
})

type SpawnUse = {
  /** 起こす呼び出しの第1引数。静的に決まらなければ `undefined`。 */
  readonly commands: readonly (string | undefined)[]
}

/**
 * `node:child_process` の起こす関数（別名と `promisify` を含む）と `SPAWN_WRAPPERS` の呼び出しを集める。
 * 第1引数は文字列リテラルか最上位 `const` の識別子だけ解く。
 */
function spawnUse(file: string, content: string): SpawnUse {
  const program = parseSourceProgram(content)
  const nodes = descendants(program)
  const spawners = new Set<string>(
    SPAWN_WRAPPERS.filter((wrapper) => wrapper.file === file).map((wrapper) => wrapper.name),
  )
  for (const node of nodes.filter((n) => stringField(n, "type") === "ImportDeclaration")) {
    const source = stringField(objectField(node, "source"), "value") ?? ""
    for (const specifier of arrayField(node, "specifiers")) {
      const local = stringField(objectField(specifier, "local"), "name") ?? ""
      if (["node:child_process", "child_process"].includes(source)) {
        if (
          stringField(specifier, "type") === "ImportSpecifier" &&
          SPAWN_FUNCTIONS.has(stringField(objectField(specifier, "imported"), "name") ?? "")
        ) {
          spawners.add(local)
        }
      } else if (
        SPAWN_WRAPPERS.some(
          (wrapper) =>
            source.endsWith(wrapper.file.split("/").at(-1) ?? "") &&
            stringField(objectField(specifier, "imported"), "name") === wrapper.name,
        )
      ) {
        spawners.add(local)
      }
    }
  }
  for (const node of nodes.filter((n) => stringField(n, "type") === "VariableDeclarator")) {
    const init = objectField(node, "init")
    const [argument] = arrayField(init, "arguments")
    if (
      stringField(objectField(init, "callee"), "name") === "promisify" &&
      spawners.has(stringField(argument, "name") ?? "")
    ) {
      spawners.add(stringField(objectField(node, "id"), "name") ?? "")
    }
  }

  const constants = new Map(
    arrayField(program, "body")
      .map((statement) => objectField(statement, "declaration") ?? statement)
      .filter(
        (statement) =>
          stringField(statement, "type") === "VariableDeclaration" &&
          stringField(statement, "kind") === "const",
      )
      .flatMap((statement) => arrayField(statement, "declarations"))
      .flatMap((declarator) => {
        const name = stringField(objectField(declarator, "id"), "name")
        const init = objectField(declarator, "init")
        const value =
          stringField(init, "type") === "Literal" ? stringField(init, "value") : undefined
        return name !== undefined && value !== undefined ? [[name, value] as const] : []
      }),
  )
  const commands = nodes.flatMap((node) => {
    const callee = objectField(node, "callee")
    if (
      stringField(node, "type") !== "CallExpression" ||
      stringField(callee, "type") !== "Identifier" ||
      !spawners.has(stringField(callee, "name") ?? "")
    ) {
      return []
    }
    const first = arrayField(node, "arguments")[0]
    if (stringField(first, "type") === "Literal") {
      return [stringField(first, "value")]
    }
    return [
      stringField(first, "type") === "Identifier"
        ? constants.get(stringField(first, "name") ?? "")
        : undefined,
    ]
  })

  return { commands }
}

// 会話の中身を外へ送る経路を足せないよう、受け口は view-server の server.ts（127.0.0.1 だけに listen する）に、
// 送り口は resident の resident-client.ts（127.0.0.1 だけへ送る）に限る。
const NETWORK_SERVER_FILE = "server/view-server/adapter/server.ts"
const NETWORK_CLIENT_FILE = "server/resident/adapter/resident-client.ts"

describe("ネットワークの口", () => {
  it("`listen` の宛先は `BIND_HOST` だけ", () => {
    const listens = listSourceFiles(SRC_ROOT).map((relPath) => ({
      relPath,
      misbound: importFactsOf(relPath).listenWithoutBindHost,
    }))

    expect(listens.filter((entry) => entry.misbound).map((entry) => entry.relPath)).toEqual([])
    expect(
      listens.some(
        (entry) =>
          entry.relPath === NETWORK_SERVER_FILE && /\.listen\(/.test(readSourceFile(entry.relPath)),
      ),
    ).toBe(true)
  })

  it("`listen` は第2引数が `BIND_HOST` でなければ拾う", () => {
    expect(listenWithoutBindHost("server.listen(port, BIND_HOST, cb)")).toBe(false)
    expect(listenWithoutBindHost('server.listen(port, "0.0.0.0", cb)')).toBe(true)
    expect(listenWithoutBindHost("server.listen(port, cb)")).toBe(true)
    expect(listenWithoutBindHost("server.listen(port)")).toBe(true)
    expect(listenWithoutBindHost("server.listen(inheritedListener, cb)")).toBe(false)
    expect(listenWithoutBindHost("const a = 1")).toBe(false)
  })

  it("`node:http` の要求の宛先は `BIND_HOST` だけ", () => {
    const requests = listSourceFiles(SRC_ROOT).flatMap((relPath) =>
      importFactsOf(relPath).httpRequestHosts.map((host) => [relPath, host]),
    )

    expect(requests).toEqual([[NETWORK_CLIENT_FILE, "BIND_HOST"]])
  })

  it("要求の宛先は、`host` の欄に識別子で書いたものだけを名前で返す", () => {
    const head = 'import { request as ask } from "node:http"\n'

    expect(httpRequestHosts(`${head}ask({ host: BIND_HOST, port }, cb)`)).toEqual(["BIND_HOST"])
    expect(httpRequestHosts(`${head}ask({ host: "example.com" })`)).toEqual([undefined])
    expect(httpRequestHosts(`${head}ask({ ...options, host: BIND_HOST })`)).toEqual([undefined])
    expect(httpRequestHosts(`${head}ask(url)`)).toEqual([undefined])
    expect(httpRequestHosts('import { createServer } from "node:http"\ncreateServer()')).toEqual([])
  })
})

function httpRequestHosts(content: string): readonly (string | undefined)[] {
  return httpRequestHostsIn(descendants(parseSourceProgram(content)))
}

/** `node:http` から取り込んだ、サーバを作る以外の関数の呼び出しごとの宛先の識別子。広げた引数があれば決まらないとみなす。 */
function httpRequestHostsIn(nodes: readonly AstNode[]): readonly (string | undefined)[] {
  const names = new Set(
    nodes
      .filter(
        (node) =>
          stringField(node, "type") === "ImportDeclaration" &&
          stringField(objectField(node, "source"), "value") === "node:http",
      )
      .flatMap((node) => arrayField(node, "specifiers"))
      .filter(
        (specifier) => stringField(objectField(specifier, "imported"), "name") !== "createServer",
      )
      .map((specifier) => stringField(objectField(specifier, "local"), "name") ?? ""),
  )
  return nodes
    .filter(
      (node) =>
        stringField(node, "type") === "CallExpression" &&
        names.has(stringField(objectField(node, "callee"), "name") ?? ""),
    )
    .map((node) => {
      const properties = arrayField(arrayField(node, "arguments")[0], "properties")
      return properties.some((property) => stringField(property, "type") !== "Property")
        ? undefined
        : stringField(
            objectField(
              properties.find(
                (property) => stringField(objectField(property, "key"), "name") === "host",
              ),
              "value",
            ),
            "name",
          )
    })
}

describe("~/.tsukumo の保存先", () => {
  it("`TSUKUMO_HOME_PLACES` の値が重複しない", () => {
    expect(duplicatedValues(Object.values(TSUKUMO_HOME_PLACES))).toEqual([])
  })

  it("同じ値を2つのキーに持たせた表は拾う", () => {
    expect(duplicatedValues(["items", "diary", "items"])).toEqual(["items"])
  })
})

function duplicatedValues(values: readonly string[]): readonly string[] {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))]
}

// `.oxlintrc.json` の `process.env`・`process.cwd` の禁止は、`process` という名前で読む形だけを拾う。
// 別名（`import p from "node:process"`）や名前空間の import を通すと禁止が素通りするので、名前を縛る。
describe("process の import", () => {
  it("`process` は `process` という名前で import する", () => {
    const offenders = listSourceFiles(SRC_ROOT).filter(
      (relPath) => importFactsOf(relPath).importsProcessUnderOtherName,
    )

    expect(offenders).toEqual([])
  })

  it("別名と名前空間の import は拾い、`process` の名前のものと名前付き import は拾わない", () => {
    expect(importsProcessUnderOtherName('import p from "node:process"')).toBe(true)
    expect(importsProcessUnderOtherName('import p from "process"')).toBe(true)
    expect(importsProcessUnderOtherName('import * as p from "node:process"')).toBe(true)

    expect(importsProcessUnderOtherName('import process from "node:process"')).toBe(false)
    expect(importsProcessUnderOtherName('import { argv } from "node:process"')).toBe(false)
    expect(importsProcessUnderOtherName('import p from "node:path"')).toBe(false)
  })
})

function importsProcessUnderOtherName(content: string): boolean {
  return descendants(parseSourceProgram(content)).some(isProcessImportUnderOtherName)
}

function isProcessImportUnderOtherName(node: AstNode): boolean {
  return (
    stringField(node, "type") === "ImportDeclaration" &&
    ["node:process", "process"].includes(stringField(objectField(node, "source"), "value") ?? "") &&
    arrayField(node, "specifiers").some(
      (specifier) =>
        stringField(specifier, "type") !== "ImportSpecifier" &&
        stringField(objectField(specifier, "local"), "name") !== "process",
    )
  )
}

/**
 * 第2引数が識別子 `BIND_HOST` でない `.listen(…)` の呼び出しがあるか。
 * 第1引数が識別子 `inheritedListener` なら除く。前のサーバが `BIND_HOST` で待ち受けたハンドルで、宛先を選び直せない。
 */
function listenWithoutBindHost(content: string): boolean {
  return descendants(parseSourceProgram(content)).some(isListenWithoutBindHost)
}

function isListenWithoutBindHost(node: AstNode): boolean {
  if (stringField(node, "type") !== "CallExpression") {
    return false
  }
  const callee = objectField(node, "callee")
  if (
    stringField(callee, "type") !== "MemberExpression" ||
    stringField(objectField(callee, "property"), "name") !== "listen"
  ) {
    return false
  }
  const [target, host] = arrayField(node, "arguments")
  const isIdentifier = (argument: AstNode | undefined, name: string): boolean =>
    stringField(argument, "type") === "Identifier" && stringField(argument, "name") === name
  return !isIdentifier(host, "BIND_HOST") && !isIdentifier(target, "inheritedListener")
}

type ImportFacts = {
  readonly listenWithoutBindHost: boolean
  readonly httpRequestHosts: readonly (string | undefined)[]
  readonly importsProcessUnderOtherName: boolean
}

// `src/` からの相対パスをキーにする。
const IMPORT_FACTS = new Map<string, ImportFacts>()

function importFactsOf(relPath: string): ImportFacts {
  const cached = IMPORT_FACTS.get(relPath)
  if (cached !== undefined) {
    return cached
  }
  const nodes = descendants(parseSourceProgram(readSourceFile(relPath)))
  const facts = {
    listenWithoutBindHost: nodes.some(isListenWithoutBindHost),
    httpRequestHosts: httpRequestHostsIn(nodes),
    importsProcessUnderOtherName: nodes.some(isProcessImportUnderOtherName),
  }
  IMPORT_FACTS.set(relPath, facts)
  return facts
}
