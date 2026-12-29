export interface KView { x: number; y: number; z: number }
export interface KBuilding { x: number; y: number; w: number; h: number }
export interface KMapHandle {
  project(x: number, y: number): [number, number]; view: KView; size: [number, number]; ready: boolean
  set(v: KView): void; film(views: (KView & { full?: boolean })[], first: number, wait?: number, px?: number): void; mark(x: number, y: number): KBuilding | null; zoom(k: number): void; fly(t: Partial<KView>, ms?: number): void
  fit(p: [number, number][], pad: number, ms?: number): void; sleep(x: boolean): void; destroy(): void
}
export function KMap(host: HTMLElement, o: KView & {
  data: string; dark?: boolean; still?: boolean; quiet?: boolean; touch?: boolean; lat?: boolean; over?: HTMLElement; max?: number; dpr?: number
  top?: (z: number) => number; lazy?: boolean; worker?: (() => Worker) | null; onMove?: () => void; busy?: () => boolean; onReady?: () => void; onBad?: () => void
}): KMapHandle
export function latin(s: string): string
