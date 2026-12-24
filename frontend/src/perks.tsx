import type { ReactNode } from 'react'

// one set for all perks: the same brown outline, soft fills, and every picture fills the same 38×38 field
const P = '#F9C3A6', M = '#BFE3CC', S = '#FBE3A0', V = '#DCCBEB', W = '#FFFDF8', B = '#BFE0EC', L = '#7A4526'
const ART: Record<string, ReactNode> = {
  balcony: <><path d="M12 25V10a5 5 0 0 1 5-5h14a5 5 0 0 1 5 5v15Z" fill={B} /><path d="M24 5v20" /><path d="M7 25h34v15H7Z" fill={W} /><path d="M5 25h38M5 43h38M14 25v18M20.7 25v18M27.3 25v18M34 25v18M7 25v18M41 25v18" /></>,
  lift: <><rect x="7" y="5" width="34" height="38" rx="5" fill={P} /><path d="M13 43V18h22v25" fill={W} /><path d="M24 18v25M20 11.5h8" /></>,
  parking: <><rect x="5" y="5" width="38" height="38" rx="9" fill={S} /><path d="M19 35V13h7a6.5 6.5 0 0 1 0 13h-7" strokeWidth="4.4" /></>,
  ac: <><rect x="5" y="7" width="38" height="18" rx="5" fill={W} /><path d="M11 19h26" /><path d="M36 12.5h1" stroke="#4F9F76" strokeWidth="3.4" /><path d="M24 31v12M18.8 34l10.4 6M29.2 34l-10.4 6" stroke="#5AA7C4" /><path d="M10 32c3 2-2 5 1 8M38 32c3 2-2 5 1 8" stroke="#5AA7C4" /></>,
  pets: <><path d="M24 23c6.5 0 12.5 6.5 12.5 12.7 0 4.3-3.2 6.9-6.7 6.9-2.3 0-3.7-1-5.8-1s-3.5 1-5.8 1c-3.5 0-6.7-2.6-6.7-6.9C11.5 29.5 17.5 23 24 23Z" fill={V} /><ellipse cx="17.5" cy="11.5" rx="4.3" ry="6" fill={V} /><ellipse cx="30.5" cy="11.5" rx="4.3" ry="6" fill={V} /><ellipse cx="8.7" cy="22" rx="3.7" ry="5.2" transform="rotate(-18 8.7 22)" fill={V} /><ellipse cx="39.3" cy="22" rx="3.7" ry="5.2" transform="rotate(18 39.3 22)" fill={V} /></>,
  sofa: <><path d="M10 32V14a8 8 0 0 1 8-8h12a8 8 0 0 1 8 8v18Z" fill={M} /><path d="M24 6v22M11 38v5M37 38v5" /><path d="M5 24.5a4.5 4.5 0 0 1 9 0V28h20v-3.5a4.5 4.5 0 0 1 9 0V33a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5Z" fill={M} /></>,
  empty: <><path d="M10 32V14a8 8 0 0 1 8-8h12a8 8 0 0 1 8 8v18Z" fill={W} /><path d="M24 6v22M11 38v5M37 38v5" /><path d="M5 24.5a4.5 4.5 0 0 1 9 0V28h20v-3.5a4.5 4.5 0 0 1 9 0V33a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5Z" fill={W} /><path d="M7 42 41 6" stroke="#FDF0D0" strokeWidth="7" /><path d="M7 42 41 6" stroke="#D9734A" strokeWidth="3" /></>,
  heat: <><path d="M9 15v26M39 15v26" /><rect x="7" y="17" width="34" height="21" rx="4" fill={P} /><path d="M15.5 17v21M24 17v21M32.5 17v21M5 43h38" /><path d="M16 5c3 2.3-2 4.5 1 7M24 5c3 2.3-2 4.5 1 7M32 5c3 2.3-2 4.5 1 7" stroke="#D9734A" /></>,
}

export const Perk = ({ n }: { n: string }) => <svg viewBox="0 0 48 48" fill="none" stroke={L} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ART[n]}</svg>
/** The floor is a plate like the parking one, with the numbers of this very flat. */
export const FloorPlate = ({ t }: { t: string }) => (
  <svg viewBox="0 0 48 48" fill="none" stroke={L} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="5" y="5" width="38" height="38" rx="9" fill={V} /><path d="M12 37h6v-4h6v-4h6v-4h6" />
    <text x="24" y="20" textAnchor="middle" fill={L} stroke="none" fontFamily="'Nunito Variable',sans-serif" fontWeight="800" fontSize={t.length > 4 ? 11.5 : 14.5}>{t}</text>
  </svg>
)
