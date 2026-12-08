// 自動の記憶の手続き。形は `autoMemoryContract`。照合は束ねる側のミドルウェアが済ませている。

import { implement } from "@orpc/server"

import { autoMemoryContract } from "../../../shared/contract/auto-memory.ts"
import { type AutoMemoryReadPorts, readAutoMemory } from "../core/auto-memory-read.ts"

/** この機能の手続きが使う関数（中身は配線が渡す）。 */
export type AutoMemoryProcedurePorts = AutoMemoryReadPorts

export function autoMemoryProcedure(ports: AutoMemoryProcedurePorts) {
  const procedure = implement(autoMemoryContract)
  return procedure.router({
    read: procedure.read.handler(() => readAutoMemory(ports)),
  })
}
