import { useEffect, useRef } from 'react'
import Lightbox from 'yet-another-react-lightbox'
import Counter from 'yet-another-react-lightbox/plugins/counter'
import Zoom from 'yet-another-react-lightbox/plugins/zoom'
import 'yet-another-react-lightbox/styles.css'
import 'yet-another-react-lightbox/plugins/counter.css'

/** Black full-screen viewer: swipe with inertia, pull up or down to close, pinch and double tap to zoom, arrows on a computer. */
export function Gallery({ photos, start, onClose }: { photos: string[]; start: number; onClose: (i: number) => void }) {
  const at = useRef(start)
  // «back» on the phone closes the photos, not the page
  useEffect(() => {
    let mine = true
    history.pushState({ ...history.state, gallery: 1 }, '')
    const pop = () => { mine = false; onClose(at.current) }
    addEventListener('popstate', pop)
    return () => { removeEventListener('popstate', pop); if (mine && history.state?.gallery) history.back() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Lightbox open index={start} close={() => onClose(at.current)} slides={photos.map((src, i) => ({ src, alt: `Фото ${i + 1}` }))} plugins={photos.length > 1 ? [Zoom, Counter] : [Zoom]}
      on={{ view: ({ index }) => { at.current = index } }}
      controller={{ closeOnPullDown: true, closeOnPullUp: true, closeOnBackdropClick: true, aria: true }}
      carousel={{ finite: true, preload: 2, padding: 0, spacing: 24, imageProps: { referrerPolicy: 'no-referrer', draggable: false } }}
      animation={{ fade: 200, swipe: 280, zoom: 250 }} zoom={{ maxZoomPixelRatio: 3, doubleTapDelay: 260, scrollToZoom: true }}
      counter={{ separator: ' / ', container: { className: 'gal-n' } }} className="gal"
      labels={{ Close: 'Закрыть', Next: 'Следующее фото', Previous: 'Предыдущее фото', 'Zoom in': 'Приблизить', 'Zoom out': 'Отдалить' }}
      render={{ buttonZoom: () => null }} />
  )
}
