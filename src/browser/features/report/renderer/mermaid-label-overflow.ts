/** 差し込んだ図で、箱のラベルの中身が `foreignObject` の枠を超えている箱の数。 */
export function clippedLabelCount(node: ParentNode): number {
  let count = 0
  for (const frame of node.querySelectorAll("g.node foreignObject")) {
    const content = frame.firstElementChild
    if (!(content instanceof Element)) {
      continue
    }
    const height = Number(frame.getAttribute("height"))
    const width = Number(frame.getAttribute("width"))
    if (content.scrollHeight > height + TOLERANCE || content.scrollWidth > width + TOLERANCE) {
      count += 1
    }
  }
  return count
}

/** 丸めの誤差を切れとは数えない幅（px）。 */
const TOLERANCE = 1
