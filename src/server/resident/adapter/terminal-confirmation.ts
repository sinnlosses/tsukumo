// 打った端末で y/N を聞く。

import process from "node:process"
import { createInterface } from "node:readline/promises"

/** 問いを出し、「はい」と答えたかを返す。 */
export type Confirmation = (question: string) => Promise<boolean>

/** 標準入力が端末でなければ、聞けないので undefined。 */
export function terminalConfirmation(): Confirmation | undefined {
  return process.stdin.isTTY ? confirmOnTerminal : undefined
}

async function confirmOnTerminal(question: string): Promise<boolean> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return /^y(?:es)?$/iu.test((await prompt.question(question)).trim())
  } catch {
    // 答えずに Ctrl-C・Ctrl-D を押した
    process.stdout.write("\n")
    return false
  } finally {
    prompt.close()
  }
}
