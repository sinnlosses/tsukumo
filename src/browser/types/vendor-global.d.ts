// 外部ライブラリが、ブラウザのグローバルに置くものの型。
//
// パッケージは npm にあるが、束ねずに素の JavaScript を `<script>` で読む（`readVendorAsset`）ので、そこから型は付いてこない。
// ここに使っている分だけを手で書く。使っていない API を足さない（書いた分が「使ってよい」の線になる）。

declare global {
  /**
   * mermaid（`/vendor/mermaid.min.js` から読む）。
   * `MermaidBlock` が図の記法を見つけたときだけ動的に読み込むので、参照する時点（読み込みの `then` の中）では必ず存在する。
   */
  const mermaid: {
    readonly initialize: (options: {
      readonly startOnLoad: boolean
      readonly theme: string
      /** `theme: "base"` のときだけ効く。値は hex のみ（CSS 変数・色名は受け取らない）。 */
      readonly themeVariables: Readonly<Record<string, string | boolean>>
      /** 群の題を置く場所。flowchart・状態図などが読む。 */
      readonly groupTitlePosition: "top-left"
      /** `sequenceDiagram` だけが読む。長さは px。 */
      readonly sequence: {
        /** 真なら `autonumber` を書かない図にも矢印の番号を振る。 */
        readonly showSequenceNumbers: boolean
        /** 真なら、矢印と覚え書きの字を登場者の間隔に合わせて折り返す。 */
        readonly wrap: boolean
        readonly width: number
        readonly height: number
        readonly actorMargin: number
        readonly wrapPadding: number
        readonly noteMargin: number
        readonly diagramMarginX: number
        readonly diagramMarginY: number
      }
      readonly securityLevel: string
      /**
       * 失敗したときに `run()`・`mount()` がエラーの絵を要素へ差すのを止める。
       * `render()` は設定によらず、絵を描かずに Promise を reject する。
       */
      readonly suppressErrorRendering: boolean
    }) => void
    /** `id` は SVG の根の `id` になり、中の id はすべてこれを頭に持つ。 */
    readonly render: (id: string, code: string) => Promise<{ readonly svg: string }>
  }

  /**
   * Chart.js（`/vendor/chart.umd.min.js` から読む）。mermaid と同じく、必要になったときだけ読み込む。
   * `defaults` は、明るい背景向けの既定値（文字も目盛り線も黒寄り）を暗い配色へ寄せるのと、`.chart-block` の
   * 高さへ収めるために触る（`themeChart`）。
   * `borderColor` は書かない。4.5.0 から、そこが既定から動いていると内蔵の colors プラグインが系列に色を配らなくなるので、線の色は `scale` の側へ書く。
   */
  const Chart: (new (
    target: Element,
    config: unknown,
  ) => {
    /**
     * 描いたものを捨てて `<canvas>` を明け渡す。
     * 同じ `<canvas>` に描き直す前に必ず呼ぶ（Chart.js は使用中の canvas に二度目を描こうとすると例外を投げる）。
     */
    readonly destroy: () => void
    readonly options: unknown
    readonly data: {
      readonly labels?: readonly unknown[]
      readonly datasets: readonly { readonly label?: string; readonly data: readonly unknown[] }[]
    }
    readonly tooltip?: {
      readonly setActiveElements: (
        active: readonly { datasetIndex: number; index: number }[],
        position: { x: number; y: number },
      ) => void
    }
    readonly setActiveElements: (active: readonly { datasetIndex: number; index: number }[]) => void
    readonly update: () => void
  }) & {
    readonly defaults: {
      color: string
      maintainAspectRatio: boolean
      readonly font: { readonly family: string }
      readonly scale: {
        readonly grid: { color: string; display: boolean }
        readonly border: { color: string }
        readonly ticks: { color: string }
      }
      readonly set: (scope: string, values: Readonly<Record<string, unknown>>) => void
      readonly plugins: {
        readonly colors: { enabled: boolean }
        readonly legend: { display: boolean }
      }
    }
    /**
     * `beforeUpdate` の `chart.config` は、`new Chart` に渡した config そのもの。
     */
    readonly register: (plugin: {
      readonly id: string
      readonly beforeLayout?: (chart: ChartInstance) => void
      /** 軸がデータから値の範囲を決めた直後。`scale.min`・`scale.max` を書き換えると、目盛りはその範囲で組まれる。 */
      readonly afterDataLimits?: (
        chart: ChartInstance,
        args: { readonly scale: { readonly id: string; min: number; max: number } },
      ) => void
      /** 軸が目盛りを組んだ直後。丸めた `scale.min`・`scale.ticks` を書き換えると、目盛りの字と描く範囲に効く。 */
      readonly afterBuildTicks?: (
        chart: ChartInstance,
        args: {
          readonly scale: {
            readonly id: string
            min: number
            readonly max: number
            readonly ticks: { value: number }[]
            readonly width: number
            readonly height: number
          }
        },
      ) => void
      readonly afterDatasetsDraw?: (chart: ChartInstance) => void
      /** 配置と要素の更新が終わった直後。ここで `chart.update()` を呼ぶと、配置をやり直す。 */
      readonly afterUpdate?: (chart: ChartInstance) => void
      readonly beforeUpdate?: (chart: {
        readonly config: {
          readonly type?: string
          readonly options?: unknown
          readonly data?: {
            readonly datasets?: {
              readonly label?: string
              type?: string
              data?: readonly unknown[]
              backgroundColor?: unknown
              borderColor?: unknown
            }[]
          }
        }
      }) => void
    }) => void
  }

  /** プラグインの描画フックが受け取る `chart` のうち、読む分。 */
  type ChartInstance = {
    readonly ctx: CanvasRenderingContext2D
    readonly canvas: HTMLCanvasElement
    /** 描く領域（余白の内側）の四辺の座標と、canvas 全体の幅。 */
    readonly chartArea: {
      readonly left: number
      readonly right: number
      readonly top: number
      readonly bottom: number
    }
    readonly width: number
    readonly height: number
    readonly config: { readonly type: string }
    readonly data: {
      readonly labels: readonly string[]
      readonly datasets: readonly {
        readonly label: string
        readonly data: readonly unknown[]
        readonly backgroundColor: unknown
        readonly borderColor: unknown
      }[]
    }
    readonly options: {
      readonly indexAxis: string
      readonly plugins: Readonly<Record<string, unknown>>
      readonly scales?: Readonly<
        Record<
          string,
          | {
              readonly min?: number
              readonly ticks?: { callback?: (value: unknown, index: number) => string | string[] }
            }
          | undefined
        >
      >
      readonly layout: {
        padding: {
          readonly left: number
          readonly right: number
          readonly top: number
          readonly bottom: number
        }
      }
    }
    /** `left`・`right`・`bottom` は、目盛りの字を含む軸の箱の辺の座標。 */
    readonly scales: Readonly<
      Record<
        string,
        {
          readonly left: number
          readonly right: number
          readonly bottom: number
          readonly getPixelForValue: (value: number) => number
        }
      >
    >
    readonly isDatasetVisible: (index: number) => boolean
    /** 棒・点は `x` `y`（値側の端の座標）、扇は `x` `y` が中心で `startAngle` `endAngle` `outerRadius` を持つ。`height` は横棒の太さで、棒以外では読まない。 */
    readonly getDatasetMeta: (index: number) => {
      readonly data: readonly {
        readonly x: number
        readonly y: number
        readonly height: number
        /** 縦棒の太さ。棒以外では読まない。 */
        readonly width: number
        readonly startAngle: number
        readonly endAngle: number
        readonly outerRadius: number
        /** `final` が真なら、動きの途中の値でなく動き終えた値を返す。 */
        readonly getProps: (
          props: readonly ("x" | "y")[],
          final: boolean,
        ) => { readonly x: number; readonly y: number }
      }[]
    }
    readonly update: () => void
  }
}

// このファイルをモジュールにして declare global を効かせるのに要る
// oxlint-disable-next-line unicorn/require-module-specifiers
export {}
