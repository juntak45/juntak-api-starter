# Juntak PDF citation viewer

Click a table cell to see its source on the page. Click the outline to find the cell in the list. The same renderer powers React and plain HTML. It draws an SVG over a supplied page image, so the browser needs no PDF engine.

## Ten-second offline demo

From the repository root, run the following command and open [the demo](http://127.0.0.1:8000/demo/).

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory ui-kit
```

The local server lets browsers load ES modules and JSON. No internet connection, API key or package install is needed. The two SEKO sea waybill specimen pages and their parse data are local. The sample keeps cell coordinates and short block excerpts. Only the demo adds three illustrative confidence scores.

Select **Needs Review** and press ArrowDown twice to reach page 2. ArrowUp goes back. Use + and - to zoom, or 0 to fit the width. The badge shows the original coordinates at every zoom level. Review includes confidence below 0.90, explicit `verified: false` and leaks. Missing confidence alone never flags a citation. Set `highlightReview: false` to disable crimson styling.

## React 18 or 19

Copy the `react/` and `vanilla/` folders together. The TypeScript component imports the shared module, declarations and stylesheet. Use it in a client component with CSS imports enabled. Keep the input arrays stable to preserve selection across renders.

```tsx
import { useMemo } from "react"
import { JuntakBBoxViewer, fromJuntakParseResponse } from "./react/JuntakBBoxViewer"

export function Review({ result }: { result: unknown }) {
  const model = useMemo(() => fromJuntakParseResponse(result, ["/page-1.webp", "/page-2.webp"]), [result])
  return <JuntakBBoxViewer {...model} style={{ height: "80dvh" }} />
}
```

## Vanilla JavaScript

Serve the copied `vanilla/` directory with your page. Give the host a height. Call the returned cleanup function when unmounting.

```html
<link rel="stylesheet" href="./vanilla/juntak-bbox-viewer.css">
<div id="viewer" style="height:75dvh"></div>
<script type="module">
  import { mountJuntakBBoxViewer, fromJuntakParseResponse } from "./vanilla/juntak-bbox-viewer.js"
  const response = await fetch("./result.json")
  const model = fromJuntakParseResponse(await response.json(), ["./page-1.webp"])
  const unmount = mountJuntakBBoxViewer(document.querySelector("#viewer"), model)
</script>
```

## Grounding data

Both components accept `{ pages, items }` directly. Page numbers start at 1. Use unique item IDs. The image must show the entire page in the same orientation as the source. Width and height describe the coordinate system used by the boxes, even when the image has more pixels.

```ts
type Page = { page: number; imageUrl: string; width: number; height: number }
type Item = {
  id: string
  label: string
  value: string
  page: number
  bbox: [number, number, number, number] // left, top, right, bottom from top left
  confidence?: number
  kind?: "cell" | "clause" | "callout" | "leak" | "diff"
  verified?: boolean
}
```

`fromJuntakParseResponse(json, pageImageUrls, side)` returns this model. Supply URLs in page order or use objects with `imageUrl`, `width` and `height` when the response lacks dimensions. Only items with matching images and known dimensions appear in the viewer. Use trusted image URLs. The renderer makes no API calls.

- **POST /api/v1/parse** reads `pages[].tables[].cells[].source_bbox` and block `bbox` values. Embedded `image_data_url` is the default when no override is supplied.
- **POST /api/v1/diff** reads `changes[].new_loc` and `new_text` by default. Pass `"old"` as the third argument with old page images for deletions. Each view uses only its own revision.
- **POST /api/v1/redact/audit** reads `fake_redaction_boxes[]` and shows hidden character counts. Supply original page dimensions as below. Metadata and text-only changes without coordinates have no overlay.

```js
const auditModel = fromJuntakParseResponse(report, [
  { imageUrl: "./audit-1.webp", width: 612, height: 792 }
])
```

For your own documents, get a [free Juntak Labs API key](https://juntaklabs.com/en/developers) with 200 requests/month and $0 Zero Data Retention. Keep keys server-side and pass only the result to the browser.

The viewer code is [MIT licensed](../LICENSE). The included specimen retains its original markings.
