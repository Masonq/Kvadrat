import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react'
import { IconArrowLeft, IconHeart, IconHeartFilled, IconShare3, IconX } from '@tabler/icons-react'
import { useStore } from '../store'
import { titleOf } from '../format'
import { ListingBody, shareListing, useDetail } from '../components/ListingBody'
import { lockScroll, scrollTop } from '../motion'
import { ZoomImg } from '../components/ZoomImg'
import { tg } from '../tg'

function Viewer({ photos, start, onClose }: { photos: string[]; start: number; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(start)
  const [zoomed, setZoomed] = useState(false)
  const close = useRef(onClose)
  // swipe up/down to close, like in messengers: the photo follows the finger, the black fades out
  const dy = useMotionValue(0)
  const bg = useTransform(dy, [-320, 0, 320], [0, 1, 0])
  const sc = useTransform(dy, [-320, 0, 320], [0.86, 1, 0.86])
  const ui = useTransform(dy, [-120, 0, 120], [0, 1, 0])
  close.current = onClose
  // mount once: jump to the tapped photo; keys; scroll lock (deps must not change while swiping)
  useEffect(() => {
    lockScroll(true)
    const el = ref.current
    if (el) el.scrollLeft = start * el.clientWidth
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current()
      if (e.key === 'ArrowRight') ref.current?.scrollBy({ left: ref.current.clientWidth, behavior: 'smooth' })
      if (e.key === 'ArrowLeft') ref.current?.scrollBy({ left: -ref.current.clientWidth, behavior: 'smooth' })
    }
    window.addEventListener('keydown', k)
    return () => { lockScroll(false); window.removeEventListener('keydown', k) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <motion.div className="viewer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
      <motion.div className="viewer-bg" style={{ opacity: bg }} />
      <motion.div className="viewer-top" style={{ opacity: ui }}>
        <span className="tnum viewer-n">{i + 1} / {photos.length}</span>
        <button className="icon-btn" onClick={onClose} aria-label="close"><IconX size={20} /></button>
      </motion.div>
      <motion.div className={`viewer-body ${zoomed ? 'zoomed' : ''}`} drag={zoomed ? false : 'y'} dragDirectionLock dragConstraints={{ top: 0, bottom: 0 }} dragElastic={1} dragMomentum={false}
        style={{ y: dy, scale: sc }}
        onDragEnd={(_, info) => {
          if (Math.abs(info.offset.y) > 110 || Math.abs(info.velocity.y) > 600) {
            const to = (info.offset.y >= 0 ? 1 : -1) * window.innerHeight
            animate(dy, to, { duration: 0.22, ease: [0.4, 0, 1, 1] }).then(() => close.current())
          } else animate(dy, 0, { type: 'spring', stiffness: 500, damping: 40 })
        }}>
        <div className="viewer-strip" ref={ref} style={zoomed ? { overflowX: 'hidden' } : undefined} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
          {photos.map((p, k) => (
            <div className="viewer-slide" key={k}>
              <ZoomImg src={p} eager={Math.abs(k - start) < 2} onZoom={(z) => { if (k === i) setZoomed(z) }} />
            </div>
          ))}
        </div>
      </motion.div>
      <motion.div className="viewer-dots" style={{ opacity: ui }}>{photos.slice(0, 30).map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</motion.div>
    </motion.div>
  )
}

/** Shareable page of one apartment: photo reel on top (left on desktop), details below (right). */
export default function Listing() {
  const { id } = useParams()
  const nav = useNavigate()
  const { t, favs, toggleFav, toast } = useStore()
  const { d, err } = useDetail(Number(id))
  const [slide, setSlide] = useState(0)
  const [viewer, setViewer] = useState<number | null>(null)
  const strip = useRef<HTMLDivElement>(null)

  useEffect(() => { scrollTop(); setSlide(0); strip.current?.scrollTo({ left: 0 }) }, [id])
  useEffect(() => {
    const w = tg()
    if (!w?.initData || !w.BackButton) return
    const back = () => nav(-1)
    w.BackButton.show(); w.BackButton.onClick(back)
    return () => { w.BackButton?.offClick(back); w.BackButton?.hide() }
  }, [nav])

  if (err) return <div className="page lp-err"><h3>{t.error}</h3><Link className="btn btn-ghost" to="/">{t.back}</Link></div>
  const photos = d?.photos || []
  const fav = d ? favs.has(d.id) : false

  return (
    <div className="page lp2">
      <div className="lp2-media">
        <div className="lp2-top">
          <button className="icon-btn glass-btn" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))} aria-label={t.back}><IconArrowLeft size={20} /></button>
          <span style={{ flex: 1 }} />
          {d && <button className="icon-btn glass-btn" onClick={() => shareListing(d.id, titleOf(d, t), toast, t.copied)} aria-label={t.share}><IconShare3 size={19} /></button>}
          {d && <button className={`icon-btn glass-btn ${fav ? 'on' : ''}`} onClick={() => toggleFav(d.id)} aria-label={t.favorites}>{fav ? <IconHeartFilled size={19} /> : <IconHeart size={19} />}</button>}
        </div>
        {d ? (
          <div className="reel-photos" ref={strip} onClick={() => setViewer(slide)}
            onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
            {photos.map((p, i) => <img key={i} src={p} alt="" referrerPolicy="no-referrer" loading={i < 2 ? 'eager' : 'lazy'} draggable={false} />)}
          </div>
        ) : <div className="skeleton" style={{ position: 'absolute', inset: 0, borderRadius: 0 }} />}
        {photos.length > 1 && <div className="reel-bars">{photos.map((_, i) => <i key={i} className={i <= slide ? 'on' : ''} />)}</div>}
        {photos.length > 1 && <span className="lp2-count tnum">{slide + 1} / {photos.length}</span>}
      </div>
      <div className="lp2-body">
        {d ? <ListingBody d={d} /> : <div className="lb"><div className="skeleton" style={{ height: 40, width: '50%' }} /><div className="skeleton" style={{ height: 200, marginTop: 16 }} /></div>}
      </div>
      <AnimatePresence>{viewer != null && <Viewer photos={photos} start={viewer} onClose={() => setViewer(null)} />}</AnimatePresence>
    </div>
  )
}
