// 端末の代わりに、常駐のサーバの入口を1つのプロセスとして走らせる。
// `tsukumo` のコマンドは疑似セッションを常駐のサーバへ頼まないので、入口の関数を直に呼ぶ。
//
//   enter <cwd>      cwd で `tsukumo` を打ったときの頼みを送る
//   stop [yes|no]    サーバを止める。答えを渡すと、端末の y/N の代わりに、問いを出してその答えを返す

import process from "node:process"

import { enterResidentServer, stopResidentServer } from "../../src/wiring/resident-entry.ts"
import { REPOSITORY_ROOT } from "./artifact.ts"

process.exitCode = await runEntry(process.argv.slice(2))

function runEntry([command, argument]: readonly string[]): Promise<number> {
  switch (command) {
    case "enter":
      return enterResidentServer(
        { env: { ...process.env }, cwd: argument ?? process.cwd() },
        REPOSITORY_ROOT,
      )
    case "stop":
      return argument === undefined
        ? stopResidentServer()
        : stopResidentServer((question) => {
            process.stdout.write(`${question}\n`)
            return Promise.resolve(argument === "yes")
          })
    default:
      throw new Error(`知らない入口: ${String(command)}`)
  }
}
