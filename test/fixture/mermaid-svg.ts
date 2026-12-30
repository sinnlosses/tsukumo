export const EXTERNAL = "https://example.invalid"

// happy-dom は svg の中の style の文を読み落とすので、style は svg の前に置く
export function svgWithExternalReferences(id: string): string {
  return [
    `<style>@import url("${EXTERNAL}/a.css"); #${id} .node { fill: red; filter: url(#${id}-shadow); } #${id} .bg { background: url(${EXTERNAL}/b.png); }</style>`,
    `<svg id="${id}">`,
    `<g marker-end="url(#${id}_arrow)" style="filter: url(#${id}-shadow); background-image: url('${EXTERNAL}/c.png'); fill: red">`,
    `<image href="${EXTERNAL}/d.png"></image>`,
    `<image xlink:href="${EXTERNAL}/e.png"></image>`,
    `<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">`,
    `<img src="${EXTERNAL}/f.png" srcset="${EXTERNAL}/g.png 2x">`,
    `<video poster="${EXTERNAL}/h.png"></video>`,
    `<input type="image" src="${EXTERNAL}/i.png">`,
    `<form action="${EXTERNAL}/j"><button formaction="${EXTERNAL}/k">x</button></form>`,
    `</div></foreignObject>`,
    `</g></svg>`,
  ].join("")
}

export function figure(id: string): string {
  return `<svg id="${id}"><g class="node"><rect data-id="${id}-box"></rect><rect data-id="${id}-state" rx="5"></rect><rect data-id="${id}-stadium" rx="17.5"></rect></g><g class="edgeLabel"><rect data-id="${id}-label" rx="6"></rect><text data-id="${id}-text"></text></g><rect class="actor" data-id="${id}-actor" rx="3"></rect><circle class="sequenceNumberCircle" data-id="${id}-number"></circle></svg>`
}
