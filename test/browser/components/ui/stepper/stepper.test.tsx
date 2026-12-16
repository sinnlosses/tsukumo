import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  Step,
  Stepper,
  type StepperProgress,
} from "../../../../../src/browser/components/ui/stepper/stepper.tsx"

afterEach(cleanup)

function renderSteps(progress: StepperProgress): HTMLElement {
  return render(
    <Stepper progress={progress} label="手順" density="compact" textSize="standard">
      <Step step={0} label="済み" />
      <Step step={1} label="今" />
      <Step step={2} label="これから" />
    </Stepper>,
  ).container
}

describe("Stepper", () => {
  it("強調ありのときだけ、強調の印が列に付き、題は進み具合の印を持つ", () => {
    const emphasized = renderSteps({ kind: "progress", activeStep: 1, emphasizeActive: true })
    const labels = [...emphasized.querySelectorAll("span[data-progress]")].map((el) => [
      el.textContent,
      el.getAttribute("data-progress"),
    ])
    expect(labels).toEqual([
      ["済み", "completed"],
      ["今", "in-progress"],
      ["これから", "not-started"],
    ])
    expect(emphasized.querySelector("ol")?.getAttribute("data-emphasis")).toBe("active")
    cleanup()

    const plain = renderSteps({ kind: "progress", activeStep: 1, emphasizeActive: false })
    expect(plain.querySelector("ol")?.getAttribute("data-emphasis")).toBe("none")
  })

  it("進み具合の無い並びは、番号を線の上に置き、列に sequence の印が付く", () => {
    const ol = renderSteps({ kind: "sequence" }).querySelector("ol")

    expect(ol?.getAttribute("data-emphasis")).toBe("sequence")
    expect(ol?.getAttribute("data-indicator-position")).toBe("on-track")
  })

  it("進み具合の並びは、横なら印を線の上に置き、縦なら線と分けて置く", () => {
    const positionOf = (orientation: "horizontal" | "vertical") =>
      render(
        <Stepper
          progress={{ kind: "progress", activeStep: 1, emphasizeActive: false }}
          label="手順"
          density="compact"
          textSize="standard"
          orientation={orientation}
        >
          <Step step={0} label="済み" />
          <Step step={1} label="今" />
        </Stepper>,
      )
        .container.querySelector("ol")
        ?.getAttribute("data-indicator-position")

    expect(positionOf("horizontal")).toBe("on-track")
    cleanup()
    expect(positionOf("vertical")).toBe("separated")
  })

  it("説明は題の下に出て、止めた段階は題が停止の状態を持ち、いつも番号の口より先に印を番号でなくする", () => {
    const { container } = render(
      <Stepper
        progress={{ kind: "progress", activeStep: 1, emphasizeActive: false }}
        label="手順"
        density="compact"
        textSize="standard"
      >
        <Step step={0} label="架空の済み" description="架空の説明" />
        <Step step={1} label="架空の停止" stopped alwaysNumbered />
        <Step step={2} label="架空の未着手" />
      </Stepper>,
    )
    const [, stoppedStep] = container.querySelectorAll("li")
    const stoppedIndicator = stoppedStep?.querySelector(".astryx-step-indicator")
    const text = container.querySelector("li")?.textContent ?? ""

    expect(text.indexOf("架空の済み")).toBeLessThan(text.indexOf("架空の説明"))
    expect(stoppedStep?.querySelector("span[data-progress]")?.getAttribute("data-status")).toBe(
      "error",
    )
    expect(stoppedIndicator?.textContent).toBe("")
  })

  it("題の字の段の口は、列に data-text-size として出る", () => {
    const { container } = render(
      <Stepper
        progress={{ kind: "progress", activeStep: 0, emphasizeActive: false }}
        label="手順"
        density="compact"
        textSize="secondary"
      >
        <Step step={0} label="題" />
      </Stepper>,
    )

    expect(container.querySelector("ol")?.getAttribute("data-text-size")).toBe("secondary")
  })
})
