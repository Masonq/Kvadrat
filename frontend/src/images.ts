import type { City } from './api'

const files = import.meta.glob('./assets/img/*.webp', { eager: true, import: 'default' }) as Record<string, string>
const im = (n: string) => files[`./assets/img/${n}.webp`]

const BG: Record<string, string> = {
  'Stari grad': 'd-stari-grad', 'Vračar': 'd-vracar', 'Savski venac': 'd-savski-venac', 'Palilula': 'd-palilula',
  'Zvezdara': 'd-zvezdara', 'Voždovac': 'd-vozdovac', 'Čukarica': 'd-cukarica', 'Novi Beograd': 'd-novi-beograd',
  'Zemun': 'd-zemun', 'Rakovica': 'd-outskirts', 'Surčin': 'd-outskirts', 'Grocka': 'd-outskirts',
}
const NS: Record<string, string> = {
  'Centar': 'ns-centar', 'Stari grad': 'ns-centar', 'Liman': 'ns-liman', 'Petrovaradin': 'ns-petrovaradin',
  'Sremska Kamenica': 'ns-petrovaradin', 'Grbavica': 'ns-new', 'Novo naselje': 'ns-new', 'Detelinara': 'ns-new',
}
const POOL: Record<City, string[]> = {
  beograd: ['d-outskirts', 'd-cukarica', 'd-vozdovac', 'd-zvezdara', 'd-palilula', 'd-novi-beograd', 'd-zemun', 'd-vracar', 'd-savski-venac', 'd-stari-grad'],
  'novi-sad': ['ns-new', 'ns-liman', 'ns-centar', 'ns-petrovaradin', 'd-outskirts', 'd-cukarica', 'd-zvezdara'],
}

/** Images for a list of districts, never repeating one while unused ones remain. */
export function districtImages(city: City, names: string[]): string[] {
  const table = city === 'beograd' ? BG : NS
  const used = new Set<string>()
  const out: (string | null)[] = names.map((n) => {
    const k = table[n]
    if (k && !used.has(k)) { used.add(k); return k }
    return null
  })
  return out.map((k) => {
    if (k) return im(k)
    const free = POOL[city].find((p) => !used.has(p)) || POOL[city][0]
    used.add(free)
    return im(free)
  })
}
