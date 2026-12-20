// 打ち直したときの「画面を出す」。前に見せたタブがまだ見えていれば前に出し、無ければ開き直す。

import type { Host, ShowViewResult } from "../../src/server/host/core/host.ts"

/**
 * `shown` は前に見せた結果。`checkShown` が `shown` で `bringToFront` が通れば開き直さない。
 * 見えていない・問えない・前に出せない・手段が無いホストでは `showView` で開き直し、その結果に差し替える。
 * `line` はハブの端末に出す1行。
 */
export async function showHubView(
  shown: ShowViewResult,
  host: Pick<Host, "showView">,
  url: string,
): Promise<{ readonly shown: ShowViewResult; readonly line: string }> {
  if (shown.kind === "ok" && shown.checkShown !== undefined && shown.bringToFront !== undefined) {
    const presence = await shown.checkShown()
    if (presence.kind === "shown" && (await shown.bringToFront()).kind === "ok") {
      return { shown, line: "打ち直されたので、格子のタブを前に出した\n" }
    }
  }
  const reopened = await host.showView(url)
  return {
    shown: reopened,
    line:
      reopened.kind === "ok"
        ? "打ち直されたので、格子のタブを開き直した\n"
        : `打ち直されたが、格子のタブを開けなかった: ${reopened.reason}（URL: ${url}）\n`,
  }
}
