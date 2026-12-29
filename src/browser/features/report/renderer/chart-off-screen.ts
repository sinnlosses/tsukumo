// 見えない入れ物の中で、Chart.js の図を動かさずに1回で描き切る口。

import { omit } from "remeda"

import { REPORT_EXPORT_LIGHT_TOKEN_VALUES } from "../../../../shared/report/report-export-token.ts"

const OFF_SCREEN = "-99999px"

/**
 * `element` の中に見えない入れ物を置き、その canvas を `read` に渡して、終わったら入れ物を外す。
 * `light` なら、入れ物にだけ明るい側のトークンを当てる。
 */
export function withOffScreenCanvas<T>(
  element: HTMLElement,
  size: { readonly width: number; readonly height: number; readonly light: boolean },
  read: (canvas: HTMLCanvasElement) => T,
): T {
  const host = element.ownerDocument.createElement("div")
  host.setAttribute("aria-hidden", "true")
  Object.assign(host.style, {
    position: "absolute",
    left: OFF_SCREEN,
    top: "0",
    width: `${String(size.width)}px`,
    height: `${String(size.height)}px`,
    visibility: "hidden",
    pointerEvents: "none",
  })
  if (size.light) {
    host.style.colorScheme = "light"
    for (const [name, value] of REPORT_EXPORT_LIGHT_TOKEN_VALUES) {
      host.style.setProperty(name, value)
    }
  }
  const canvas = element.ownerDocument.createElement("canvas")
  canvas.width = size.width
  canvas.height = size.height
  host.append(canvas)
  element.append(host)
  try {
    return read(canvas)
  } finally {
    host.remove()
  }
}

/** canvas の大きさのまま動かさずに描き（描いた直後の画が途中にならない）、`read` に渡して、終わったら捨てる。 */
export function withStillChart<T>(
  canvas: HTMLCanvasElement,
  config: unknown,
  read: (chart: InstanceType<typeof Chart>) => T,
  devicePixelRatio?: number,
): T {
  const { options, ...rest }: Record<string, unknown> = isRecord(config)
    ? omit(config, ["tsukumo"])
    : {}
  const chart = new Chart(canvas, {
    ...rest,
    options: {
      ...(isRecord(options) ? options : {}),
      animation: false,
      responsive: false,
      ...(devicePixelRatio === undefined ? {} : { devicePixelRatio }),
    },
  })
  try {
    return read(chart)
  } finally {
    chart.destroy()
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
