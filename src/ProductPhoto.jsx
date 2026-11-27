import { useEffect, useState } from 'react'
import { canLookupOnline, findOnlinePhoto, forgetCache, imageLoads, localPhotoUrl, readCache } from './photo.js'

const ICONS = {
  food: <><path d="M5 9h14l-1.2 10.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 9z" /><path d="M8.5 9V7a3.5 3.5 0 0 1 7 0v2" /></>,
  drink: <><path d="M7 3h10l-1 6H8L7 3z" /><path d="M8 9l1 11a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1l1-11" /><path d="M9 14h6" /></>,
  beauty: <><path d="M9.5 3h5v4h-5z" /><path d="M8 7h8v3H8z" /><path d="M7 10h10v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9z" /></>,
  home: <><path d="M4 11h16" /><path d="M5 11c0 5 3 8 7 8s7-3 7-8" /><path d="M9 21h6" /><path d="M9 4c0 1.5 1.5 1.5 1.5 3M13.5 4c0 1.5 1.5 1.5 1.5 3" /></>,
  toy: <><circle cx="12" cy="13" r="5" /><circle cx="6.5" cy="7" r="2.5" /><circle cx="17.5" cy="7" r="2.5" /><path d="M10 13h.01M14 13h.01M10.5 15.5c1 .7 2 .7 3 0" /></>,
  paper: <><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z" /><path d="M14.5 6.5l3 3" /></>,
  tech: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>,
  wear: <><path d="M8 4l-5 3 2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0z" /></>,
  baby: <><path d="M10 2h4v3h-4z" /><path d="M9 5h6l1 3v11a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V8l1-3z" /><path d="M8 12h8M8 16h8" /></>,
  box: <><path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" /><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9" /></>,
}

const RULES = [
  [/baby|diaper/i, 'baby'],
  [/beverage|tea|coffee|dairy|oil|ghee/i, 'drink'],
  [/cosmetic|perfume/i, 'beauty'],
  [/crock|plastic|home/i, 'home'],
  [/toy|sport|gift/i, 'toy'],
  [/station/i, 'paper'],
  [/electr/i, 'tech'],
  [/hosiery|garment|shoe|jewel/i, 'wear'],
  [/grocery|food|confection|snack|pulse|spice|bakery|fruit|vegetable|cereal|meet|meat|poultry|fish|pet/i, 'food'],
]

function iconFor(category) {
  const rule = RULES.find(([pattern]) => pattern.test(category || ''))
  return ICONS[rule ? rule[1] : 'box']
}

export default function ProductPhoto({ barcode, category, name }) {
  // phase: loading | photo | none
  const [state, setState] = useState({ phase: 'loading' })

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const show = (next) => { if (!cancelled) setState(next) }
    setState({ phase: 'loading' })

    ;(async () => {
      // 1. The shop's own photo: public/images/<barcode>.jpg
      const local = localPhotoUrl(barcode)
      if (await imageLoads(local)) return show({ phase: 'photo', url: local })
      if (cancelled) return

      // 2. Open *Facts databases, exact barcode match only
      if (canLookupOnline(barcode)) {
        const cached = readCache(barcode)
        let hit = cached?.url ? cached : null
        if (hit && !(await imageLoads(hit.url))) { forgetCache(barcode); hit = null }
        if (!hit && !cached?.miss) {
          hit = await findOnlinePhoto(barcode, controller.signal)
          if (hit && !(await imageLoads(hit.url))) { forgetCache(barcode); hit = null }
        }
        if (hit) return show({ phase: 'photo', url: hit.url, source: hit.source })
      }

      // 3. Nothing found: placeholder
      show({ phase: 'none' })
    })()

    return () => { cancelled = true; controller.abort() }
  }, [barcode])

  return (
    <figure className={`photo ${state.phase}`}>
      <div className="photo-box">
        {state.phase === 'loading' && <div className="shimmer" role="status" aria-label="Loading photo" />}
        {state.phase === 'photo' && <img src={state.url} alt={name} />}
        {state.phase === 'none' && (
          <div className="placeholder" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              {iconFor(category)}
            </svg>
            <span>No photo yet</span>
          </div>
        )}
      </div>
      {state.phase === 'photo' && state.source && <figcaption>Photo: {state.source}</figcaption>}
    </figure>
  )
}
