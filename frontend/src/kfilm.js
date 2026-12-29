// the frames of the flight, drawn beside the page (see film in kmap.js), so the scroll never waits for them
import { KMap } from './kmap'
import cyr from '@fontsource-variable/golos-text/files/golos-text-cyrillic-wght-normal.woff2?url'
import lat from '@fontsource-variable/golos-text/files/golos-text-latin-wght-normal.woff2?url'
import ext from '@fontsource-variable/golos-text/files/golos-text-latin-ext-wght-normal.woff2?url'

let m = null, start = null, mark = ''
const FONTS = [[cyr, 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116'], [ext, 'U+0100-02BA'], [lat, 'U+0000-00FF']]
const fonts = () => Promise.all(FONTS.map(([u, r]) => { const f = new FontFace('Golos Text Variable', `url(${u})`, { weight: '400 900', unicodeRange: r }); self.fonts.add(f); return f.load() }))
self.onmessage = async ({ data: q }) => {
  try {
    if (q.buf) {
      // without its letters the frame would differ from the page: better the page draws by itself
      start = (async () => { m = KMap(null, q); await Promise.all([m.load(q.data, q.buf), fonts()]) })()
      return await start
    }
    await start
    if (q.spot && mark !== q.spot.join()) { mark = q.spot.join(); m.mark(...q.spot) }
    const c = m.shot(q.f, q.W, q.H, q.R)
    self.postMessage({ id: q.id, f: q.f, W: q.W, H: q.H, R: q.R, c }, [c])
  } catch { self.postMessage({ bad: true }) }
}
