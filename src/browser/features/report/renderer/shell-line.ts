// shell の塊の行を、コマンドと出力に分ける。`$ ` で始まる行がコマンド、それ以外が出力。
// 1つずつ写すための、コマンドのまとまりもここで切る。

export type ShellLineKind = "command" | "output"

/** 1つのコマンド。行は塊の中の 1 から数えた番号で、行末が `\` のコマンドは続きの行までを含む。 */
export type ShellCommand = {
  readonly firstLine: number
  readonly lastLine: number
  /** 頭の `$ ` を外した字。 */
  readonly text: string
}

const SHELL_LANGUAGES: readonly string[] = ["bash", "sh", "zsh", "console", "shell"]

const COMMAND_PREFIX = "$ "

/**
 * 行ごとの種別。shell の言語でない・`$ ` で始まる行が 1 つも無いときは `undefined`（分けない）。
 * 行末が `\` のコマンドの次の行は、続きなのでコマンドに数える。
 */
export function shellLineKinds(
  language: string,
  source: string,
): readonly ShellLineKind[] | undefined {
  if (!SHELL_LANGUAGES.includes(language)) {
    return undefined
  }
  const rows = source.split("\n")
  const kinds = rows.reduce<readonly ShellLineKind[]>((previous, line, index) => {
    const continued = previous.at(-1) === "command" && isContinued(rows[index - 1] ?? "")
    return [...previous, line.startsWith(COMMAND_PREFIX) || continued ? "command" : "output"]
  }, [])
  return kinds.includes("command") ? kinds : undefined
}

/** コマンドの行だけを、頭の `$ ` を外して改行で連ねる。 */
export function shellCommandText(source: string, kinds: readonly ShellLineKind[]): string {
  return source
    .split("\n")
    .filter((_, index) => kinds[index] === "command")
    .map(withoutPrompt)
    .join("\n")
}

/**
 * shell の塊を1つずつのコマンドに切る。shell の言語でなければ空。
 * `$ ` で始まる行が 1 つも無い塊は、空の行と `#` のコメントの行のほかを全部コマンドとして読む。
 */
export function shellCommands(language: string, source: string): readonly ShellCommand[] {
  if (!SHELL_LANGUAGES.includes(language)) {
    return []
  }
  const hasPrompt = shellLineKinds(language, source) !== undefined
  const rows = source.split("\n")
  return rows.reduce<readonly ShellCommand[]>((commands, line, index) => {
    const previous = commands.at(-1)
    const lineNumber = index + 1
    if (previous?.lastLine === index && isContinued(rows[index - 1] ?? "")) {
      const text = `${previous.text}\n${line}`
      return [...commands.slice(0, -1), { ...previous, lastLine: lineNumber, text }]
    }
    const isCommand = hasPrompt ? line.startsWith(COMMAND_PREFIX) : !/^\s*(?:#|$)/.test(line)
    return isCommand
      ? [...commands, { firstLine: lineNumber, lastLine: lineNumber, text: withoutPrompt(line) }]
      : commands
  }, [])
}

function isContinued(line: string): boolean {
  return line.endsWith("\\")
}

function withoutPrompt(line: string): string {
  return line.startsWith(COMMAND_PREFIX) ? line.slice(COMMAND_PREFIX.length) : line
}
