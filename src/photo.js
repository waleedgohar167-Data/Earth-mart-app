// Product photo lookup: local file first, then the Open *Facts databases by exact barcode.
// Never guesses: no image search, no "similar product" fallback.

const SOURCES = [
  { name: 'Open Food Facts', host: 'world.openfoodfacts.org' },
  { name: 'Open Beauty Facts', host: 'world.openbeautyfacts.org' },
  { name: 'Open Products Facts', host: 'world.openproductsfacts.org' },
]
const CACHE_PREFIX = 'earthmart:photo:'
const MISS_TTL = 7 * 24 * 60 * 60 * 1000 // re-check "no photo" answers after a week
const TIMEOUT = 7000

export const localPhotoUrl = (barcode) => `/images/${encodeURIComponent(barcode)}.jpg`

// Only real retail barcodes are looked up online; shop codes are skipped.
export const canLookupOnline = (barcode) => /^(\d{8}|\d{12}|\d{13})$/.test(barcode)

export function readCache(barcode) {
  try {
    const entry = JSON.parse(localStorage.getItem(CACHE_PREFIX + barcode))
    if (!entry) return null
    if (entry.url) return entry
    if (entry.miss && Date.now() - entry.miss < MISS_TTL) return entry
  } catch { /* storage blocked or bad entry */ }
  return null
}

function writeCache(barcode, entry) {
  try { localStorage.setItem(CACHE_PREFIX + barcode, JSON.stringify(entry)) } catch { /* ignore */ }
}

export function forgetCache(barcode) {
  try { localStorage.removeItem(CACHE_PREFIX + barcode) } catch { /* ignore */ }
}

// Resolves true when the image at `src` really loads.
export function imageLoads(src) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img.naturalWidth > 0)
    img.onerror = () => resolve(false)
    img.src = src
  })
}

async function askSource(source, barcode, signal) {
  const url = `https://${source.host}/api/v2/product/${barcode}.json?fields=image_front_url,image_url`
  const timer = new AbortController()
  const timeout = setTimeout(() => timer.abort(), TIMEOUT)
  const abort = () => timer.abort()
  signal?.addEventListener('abort', abort)
  try {
    const res = await fetch(url, { signal: timer.signal })
    if (res.status === 404) return { found: null } // a definite "not in this database"
    if (!res.ok) return { failed: true }
    const data = await res.json()
    const image = data?.product?.image_front_url || data?.product?.image_url
    return { found: typeof image === 'string' && /^https:\/\//.test(image) ? image : null }
  } catch {
    return { failed: true }
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', abort)
  }
}

// Returns { url, source } or null. Remembers the answer in localStorage.
export async function findOnlinePhoto(barcode, signal) {
  if (!canLookupOnline(barcode)) return null
  let anyFailed = false
  for (const source of SOURCES) {
    if (signal?.aborted) return null
    const answer = await askSource(source, barcode, signal)
    if (answer.failed) { anyFailed = true; continue }
    if (answer.found) {
      const hit = { url: answer.found, source: source.name }
      writeCache(barcode, hit)
      return hit
    }
  }
  // Only remember "no photo" when every database answered; a network error should retry next time.
  if (!anyFailed && !signal?.aborted) writeCache(barcode, { miss: Date.now() })
  return null
}
