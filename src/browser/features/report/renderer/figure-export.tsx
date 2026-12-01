// 拡大した図を PNG で保存する口。拡大の面の下の帯に、保存のボタンと結果の1行を出す。
// 画面が図を `<canvas>` に描いて PNG にし、サーバが保存先に書く（「HTML で保存」と同じ保存先・同じ「Finder で表示」）。
// 結果は拡大の面を閉じるまで残る。

import { type ReactElement, useState } from "react"

import { Button } from "../../../components/ui/button/button.tsx"
import { useSession } from "../../../stores/session.ts"
import styles from "./figure-export.module.css"

type FigureExportState =
  | { readonly kind: "idle" }
  | { readonly kind: "saving" }
  | { readonly kind: "saved"; readonly path: string; readonly fileName: string }
  | { readonly kind: "failed"; readonly reason: string }

/** 図の寸法に掛ける倍率。拡大しても字が潰れない細かさにする。 */
const RASTER_SCALE = 2

/** 描く長辺の上限（px）。大きな図でも canvas の上限を越えない。 */
const MAX_RASTER_LONG_SIDE = 8192

const NOT_PNG_REASON = "図を PNG にできなかった"
const FAILED_REASON = "サーバに繋がらず保存できなかった"

type FigureExportBarProps = {
  /** 拡大の面に出している図（svg の data URL）。 */
  readonly src: string
}

export function FigureExportBar(props: FigureExportBarProps): ReactElement {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const [state, setState] = useState<FigureExportState>({ kind: "idle" })

  const save = async (): Promise<void> => {
    setState({ kind: "saving" })
    const png = await pngBase64(props.src)
    if (png === "") {
      setState({ kind: "failed", reason: NOT_PNG_REASON })
      return
    }
    const result = await dispatchAwaited((client) => client.reportExport.saveFigure({ png }))
    if (result.kind === "ok") {
      setState({ kind: "saved", path: result.value.path, fileName: result.value.fileName })
      return
    }
    setState({ kind: "failed", reason: result.kind === "invalid" ? result.reason : FAILED_REASON })
  }

  const reveal = (path: string): void => {
    void dispatchAwaited((client) => client.reportExport.revealInFinder({ path }))
  }

  // 結果は保存のボタンと入れ替えて1行に収める（帯は2行までで、折り返すと画面の下端で切れる）。
  switch (state.kind) {
    case "idle":
    case "saving":
      return (
        <span className={styles["bar"]}>
          {action(
            state.kind === "saving" ? "保存しています" : "PNG で保存",
            state.kind === "saving",
            () => void save(),
          )}
        </span>
      )
    case "saved":
      return (
        <span className={styles["bar"]} role="status">
          <span className={styles["mark"]}>✓ 保存した</span>
          <bdi className={styles["file-name"]} title={state.path}>
            {state.fileName}
          </bdi>
          {action("Finder で表示", false, () => reveal(state.path))}
        </span>
      )
    case "failed":
      return (
        <span className={styles["bar"]} role="alert">
          <span className={styles["mark"]}>保存できなかった</span>
          <span className={styles["reason"]}>{state.reason}</span>
          {action("もう一度", false, () => void save())}
        </span>
      )
  }
}

function action(label: string, disabled: boolean, onClick: () => void): ReactElement {
  return (
    <Button
      variant="outline-surface"
      size="label"
      pressed="none"
      disabled={disabled}
      disclosure={{ kind: "none" }}
      className={styles["action"]}
      onClick={onClick}
    >
      {label}
    </Button>
  )
}

/** svg の data URL を、倍率を掛けた寸法の PNG（base64。`data:` の頭なし）にする。できなければ空文字。 */
async function pngBase64(src: string): Promise<string> {
  try {
    const image = new Image()
    image.src = src
    await image.decode()
    const scale = Math.min(
      RASTER_SCALE,
      MAX_RASTER_LONG_SIDE / Math.max(image.naturalWidth, image.naturalHeight, 1),
    )
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext("2d")
    if (context === null) {
      return ""
    }
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL("image/png").replace(/^data:image\/png;base64,/, "")
  } catch {
    // 読めない svg と、canvas が書き出しを拒むときは PNG にできない
    return ""
  }
}
