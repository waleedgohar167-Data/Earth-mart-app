import { useEffect, useState } from 'react'
import Scanner from './Scanner.jsx'
import ProductPhoto from './ProductPhoto.jsx'
import { cleanBarcode, findProduct, formatPrice } from './lookup.js'

function parseHash() {
  const h = window.location.hash.replace(/^#\/?/, '')
  if (h === 'scan') return { view: 'scan' }
  if (h.startsWith('p/')) {
    let code = h.slice(2)
    try { code = decodeURIComponent(code) } catch { /* keep raw */ }
    return { view: 'lookup', code }
  }
  return { view: 'home' }
}

const go = (path) => { window.location.hash = path }
const goProduct = (code) => go('/p/' + encodeURIComponent(code))

const ScanIcon = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
    <path d="M7 8v8M10.5 8v8M13.5 8v8M17 8v8" />
  </svg>
)

function Home({ count }) {
  const [code, setCode] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const c = cleanBarcode(code)
    if (c) goProduct(c)
  }
  return (
    <main className="screen home">
      <header className="brand">
        <div className="logo" aria-hidden="true"><span /><span /><span /><span /><span /></div>
        <h1>Earth Mart</h1>
        <p>Scan any product to check its price</p>
      </header>

      <button className="btn primary big" onClick={() => go('/scan')}>
        <ScanIcon /> Scan Barcode
      </button>

      <div className="divider"><span>or type it</span></div>

      <form className="manual" onSubmit={submit}>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Enter barcode number"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck="false"
          enterKeyHint="search"
          aria-label="Barcode"
        />
        <button className="btn dark" type="submit" disabled={!cleanBarcode(code)}>Find</button>
      </form>

      {count != null && <p className="count">{count.toLocaleString('en-PK')} products in store</p>}
    </main>
  )
}

function Row({ label, children }) {
  return (
    <div className="row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function Result({ barcode, product }) {
  const hasPrice = product.price != null
  return (
    <main className="screen result">
      <article className="card">
        <ProductPhoto barcode={barcode} category={product.cat} name={product.name} />
        <div className="card-top">
          {product.cat && <span className="chip">{product.cat}</span>}
          <h2>{product.name}</h2>
          {hasPrice && (
            <div className="price">
              <span className="cur">Rs</span>
              <span className="amt">{formatPrice(product.price)}</span>
            </div>
          )}
        </div>
        <dl className="details">
          <Row label="Barcode"><span className="mono">{barcode}</span></Row>
          {product.cat && <Row label="Category">{product.cat}</Row>}
          {product.cls && <Row label="Class">{product.cls}</Row>}
          {product.pack != null && <Row label="Pack unit">{product.pack}</Row>}
        </dl>
      </article>
      <div className="actions">
        <button className="btn primary" onClick={() => go('/scan')}><ScanIcon /> Scan Next</button>
        <button className="btn ghost dark-text" onClick={() => go('/')}>Home</button>
      </div>
    </main>
  )
}

function NotFound({ code }) {
  return (
    <main className="screen notfound">
      <div className="nf-icon" aria-hidden="true">?</div>
      <h2>No product with this barcode</h2>
      <p className="mono nf-code">{code}</p>
      <p className="muted">Check the number, or scan the barcode again.</p>
      <div className="actions">
        <button className="btn primary" onClick={() => go('/scan')}><ScanIcon /> Scan Again</button>
        <button className="btn ghost dark-text" onClick={() => go('/')}>Home</button>
      </div>
    </main>
  )
}

export default function App() {
  const [route, setRoute] = useState(parseHash)
  const [products, setProducts] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const onHash = () => { setRoute(parseHash()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    let alive = true
    setLoadError(false)
    fetch('/products.json')
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json() })
      .then((data) => { if (alive) setProducts(data) })
      .catch(() => { if (alive) setLoadError(true) })
    return () => { alive = false }
  }, [attempt])

  let body
  let key = route.view
  if (route.view === 'scan') {
    body = (
      <main className="screen scan">
        <Scanner onDetected={goProduct} onCancel={() => go('/')} />
      </main>
    )
  } else if (route.view === 'lookup') {
    key = 'p:' + route.code
    if (loadError) {
      body = (
        <main className="screen notfound">
          <h2>Could not load the product list</h2>
          <p className="muted">Check your internet connection and try again.</p>
          <div className="actions">
            <button className="btn primary" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
          </div>
        </main>
      )
    } else if (!products) {
      key = 'loading'
      body = <main className="screen loading"><span className="spinner dark" />Looking up…</main>
    } else {
      const hit = findProduct(products, route.code)
      body = hit ? <Result {...hit} /> : <NotFound code={cleanBarcode(route.code)} />
    }
  } else {
    body = <Home count={products ? Object.keys(products).length : null} />
  }

  return (
    <div className={`app view-${route.view}`}>
      {route.view !== 'home' && (
        <nav className="topbar">
          <button className="back" onClick={() => go('/')} aria-label="Back to home">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <span>Earth Mart</span>
        </nav>
      )}
      <div className="stage" key={key}>{body}</div>
    </div>
  )
}
