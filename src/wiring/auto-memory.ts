// 自動の記憶の配線。保存先のディレクトリを読む口を選ぶ（内訳の口は、内訳の手続きと同じ鍵を配信の差し替えから受ける）。

import { readAutoMemoryDirectory } from "../server/auto-memory/adapter/auto-memory-directory.ts"
import type { AutoMemoryProcedurePorts } from "../server/auto-memory/adapter/auto-memory-procedure.ts"
import type { DiagnosticLog } from "../server/diagnostic/core/diagnostic.ts"
import { failureDiagnostic } from "./failure-diagnostic.ts"
import { foldPortFailure } from "./fold-port-failure.ts"
import type { WiringContext } from "./wiring-context.ts"

export function wireAutoMemory(
  context: WiringContext,
  diagnosticLog: DiagnosticLog,
): { readonly rpc: Pick<AutoMemoryProcedurePorts, "readAutoMemoryDirectory"> } {
  const reportFailure = failureDiagnostic(diagnosticLog, context.now)
  return {
    rpc: {
      readAutoMemoryDirectory: foldPortFailure(
        reportFailure,
        { feature: "auto-memory", place: "read-directory" },
        { kind: "unreadable" },
        readAutoMemoryDirectory,
      ),
    },
  }
}
