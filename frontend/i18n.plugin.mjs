// Wraps every Russian text of the interface in t(): the sources stay readable, a new text is translated by adding it to src/lang/*.json.
// `node i18n.plugin.mjs` lists the texts that have no translation yet.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseAst } from 'vite'

const RU = /[а-яё]/i
const SKIP = /(pages\/Admin|src\/i18n)\.tsx?$/       // the admin is Russian only
const OFF = /\/\/ i18n-off[\s\S]*?\/\/ i18n-on/g

/** JSX drops line breaks with the spaces around them. */
const jsx = (s) => (s.includes('\n') ? s.split('\n').map((l, i, a) => (i ? l.trimStart() : l)).map((l, i, a) => (i < a.length - 1 ? l.trimEnd() : l)).filter(Boolean).join(' ') : s).replace(/&nbsp;/g, '\u00a0')
export const keyOf = (s) => s.replace(/^[ \n]+|[ \n]+$/g, '')

export function convert(code, file, found = new Set()) {
  if (!RU.test(code)) return null
  const off = [...code.matchAll(OFF)].map((m) => [m.index, m.index + m[0].length])
  const edits = []
  const put = (a, b, x) => edits.push([a, b, x])
  const use = (s) => { found.add(keyOf(s)); return JSON.stringify(s) }
  const walk = (n, up, role) => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) { n.forEach((x) => walk(x, up, role)); return }
    if (typeof n.type !== 'string' || /^TS.*(Type|Keyword|Interface)/.test(n.type) || n.type === 'ImportDeclaration') return
    if (off.some(([a, b]) => n.start >= a && n.end <= b)) return
    if (n.type === 'JSXText') { const s = jsx(n.value ?? n.raw); if (RU.test(s)) put(n.start, n.end, `{_t(${use(s)})}`); return }
    if (n.type === 'Literal') {
      if (typeof n.value !== 'string' || !RU.test(n.value) || (up.type === 'Property' && role === 'key') || (up.type === 'BinaryExpression' && /^[!=]==?$/.test(up.operator))) return
      const x = `_t(${use(n.value)})`
      put(n.start, n.end, up.type === 'JSXAttribute' ? `{${x}}` : x)
      return
    }
    if (n.type === 'TemplateLiteral' && up.type !== 'TaggedTemplateExpression' && n.quasis.some((q) => RU.test(q.value.cooked))) {
      const e = n.expressions
      const k = n.quasis.map((q, i) => q.value.cooked + (i < e.length ? `{${i}}` : '')).join('')
      if (!e.length) put(n.start, n.end, `_t(${use(k)})`)
      else {
        put(n.start, e[0].start, `_t(${use(k)}, (`)
        e.forEach((x, i) => put(x.end, i < e.length - 1 ? e[i + 1].start : n.end, i < e.length - 1 ? '), (' : '))'))
        e.forEach((x) => walk(x, n, 'expressions'))
      }
      return
    }
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end' && n[k] && typeof n[k] === 'object') walk(n[k], n, k)
  }
  walk(parseAst(code, { lang: file.endsWith('x') ? 'tsx' : 'ts' }), {}, '')
  if (!edits.length) return null
  let out = code
  for (const [a, b, x] of edits.sort((p, q) => q[0] - p[0])) out = out.slice(0, a) + x + out.slice(b)
  return `import { t as _t } from '/src/i18n';` + out
}

export const i18n = () => ({
  name: 'kvart-i18n', enforce: 'pre',
  transform(code, id) {
    const f = id.split('?')[0]
    if (!/\/src\/.*\.tsx?$/.test(f) || SKIP.test(f)) return null
    const out = convert(code, f)
    return out ? { code: out, map: null } : null
  },
  // the languages are loaded before the app, so the app itself starts one step later: ask for it early
  transformIndexHtml: { order: 'post', handler(html, { bundle }) {
    const c = Object.values(bundle || {}).find((x) => x.type === 'chunk' && x.name === 'Root')
    return c ? [c.fileName, ...c.imports].map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: '/' + f }, injectTo: 'head' })) : html
  } },
})

export function texts(root) {
  const found = new Set()
  const dir = (d) => readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = join(d, e.name); if (e.isDirectory()) dir(p); else if (/\.tsx?$/.test(p) && !SKIP.test(p)) convert(readFileSync(p, 'utf8'), p, found) })
  dir(join(root, 'src'))
  return [...found]
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const root = import.meta.dirname, all = texts(root)
  let bad = 0
  for (const l of ['sr', 'en']) {
    let d = {}
    try { d = JSON.parse(readFileSync(join(root, `src/lang/${l}.json`), 'utf8')) } catch { /* not written yet */ }
    const miss = all.filter((s) => !d[s])
    const odd = all.filter((s) => d[s] && (s.match(/\{\d\}/g) || []).sort().join() !== (d[s].match(/\{\d\}/g) || []).sort().join())
    const old = Object.keys(d).filter((s) => !all.includes(s))
    bad += miss.length + odd.length
    if (process.argv[2] === l) console.log(miss.join('\n'))
    else if (!process.argv[2]) console.log(`${l}: ${all.length} texts, ${miss.length} not translated, ${odd.length} with other gaps, ${old.length} unused`, miss.slice(0, 5), odd.slice(0, 5))
  }
  if (bad && !process.argv[2]) process.exit(1)
}
