import { afterEach, expect, it } from "vitest"

import { tabbableIn } from "../../../src/browser/utils/tab-order.ts"

afterEach(() => {
  document.body.replaceChildren()
})

it("止まれる口を DOM の順に返し、押せない・inert の中・隠れた・tabindex が負の口を飛ばし、aria-disabled は飛ばさない", () => {
  document.body.innerHTML = `
    <div id="root">
      <button id="first">架空1</button>
      <button id="disabled" disabled>架空2</button>
      <div inert><button id="inert">架空3</button></div>
      <button id="hidden" style="display: none">架空4</button>
      <div style="visibility: hidden"><a id="invisible" href="#">架空5</a></div>
      <button id="negative" tabindex="-1">架空6</button>
      <span>架空7</span>
      <button id="aria-disabled" aria-disabled="true">架空8</button>
      <input id="field" />
      <div id="focusable" tabindex="0">架空9</div>
    </div>
  `
  const root = document.getElementById("root")
  if (root === null) {
    throw new Error("root が無い")
  }

  expect(tabbableIn(root).map((element) => element.id)).toEqual([
    "first",
    "aria-disabled",
    "field",
    "focusable",
  ])
})
