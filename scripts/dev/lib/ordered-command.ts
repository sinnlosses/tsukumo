// `pnpm run` のコマンドを順に打ち、検証の錠が要るコマンドは錠を占有してから打つ。
// 子の終了を非同期に待ち、錠を持っている間も更新時刻の書き直しを止めない。

import { spawn } from "node:child_process"
import process from "node:process"

import { type ExclusionOptions, occupyExclusion } from "./verification-lock.ts"

/** `pnpm run <args>` の1コマンド。`exclusive` は検証の錠の中で打つか。 */
export type OrderedCommand = {
  readonly args: readonly string[]
  readonly exclusive: boolean
}

type RunCommand = (args: readonly string[]) => Promise<number>

/**
 * 落ちたコマンドで止まり、その終了コードを返す。錠は最初の `exclusive` のコマンドの前で占有し、最後に解放する。
 * 錠を諦めたら、錠の要るコマンドを打たずに理由を `notify` へ出して 1 を返す。
 */
export async function runCommandsInOrder(
  commands: readonly OrderedCommand[],
  run: RunCommand,
  lock: { readonly directory: string; readonly options: ExclusionOptions },
): Promise<number> {
  const firstExclusive = commands.findIndex((command) => command.exclusive)
  if (firstExclusive === -1) {
    return runUntilFailure(commands, run)
  }
  const status = await runUntilFailure(commands.slice(0, firstExclusive), run)
  if (status !== 0) {
    return status
  }
  const exclusion = await occupyExclusion(lock.directory, lock.options)
  if (exclusion.kind === "timed-out") {
    lock.options.notify(exclusion.message)
    return 1
  }
  try {
    return await runUntilFailure(commands.slice(firstExclusive), run)
  } finally {
    exclusion.release()
  }
}

/** `pnpm run <args>` を標準入出力を受け継いで起こし、終了コードで決まる（シグナルで終わったら 1）。 */
export function spawnPnpmRun(
  root: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn("pnpm", ["run", ...args], { cwd: root, env, stdio: "inherit" })
    child.on("error", reject)
    child.on("close", (code) => resolve(code ?? 1))
  })
}

async function runUntilFailure(
  commands: readonly OrderedCommand[],
  run: RunCommand,
): Promise<number> {
  for (const command of commands) {
    const status = await run(command.args)
    if (status !== 0) {
      return status
    }
  }
  return 0
}
