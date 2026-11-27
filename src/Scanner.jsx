import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats as F } from 'html5-qrcode'

const FORMATS = [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF, F.QR_CODE]

function explain(err) {
  const name = err?.name || ''
  const msg = String(err?.message || err || '')
  if (!window.isSecureContext) {
    return {
      title: 'Camera needs a secure page',
      body: 'Phone cameras only work on https:// addresses. Open the https link, or type the barcode instead.',
    }
  }
  if (name === 'NotAllowedError' || /permission|denied|NotAllowed/i.test(msg)) {
    return {
      title: 'Camera permission denied',
      body: 'Allow camera access for this site in your browser settings (tap the lock icon in the address bar), then try again. You can also type the barcode instead.',
    }
  }
  if (name === 'NotFoundError' || /NotFound|no camera/i.test(msg)) {
    return { title: 'No camera found', body: 'This device has no camera available. Type the barcode instead.' }
  }
  if (name === 'NotReadableError' || /NotReadable|in use/i.test(msg)) {
    return { title: 'Camera is busy', body: 'Another app is using the camera. Close it and try again.' }
  }
  return { title: 'Could not start the camera', body: 'Try again, or type the barcode instead.' }
}

export default function Scanner({ onDetected, onCancel }) {
  const [status, setStatus] = useState('starting') // starting | scanning | error
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const onDetectedRef = useRef(onDetected)
  onDetectedRef.current = onDetected

  useEffect(() => {
    let cancelled = false
    let done = false
    setStatus('starting')
    setError(null)

    const scanner = new Html5Qrcode('reader', {
      formatsToSupport: FORMATS,
      experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      verbose: false,
    })

    const started = scanner
      .start(
        { facingMode: 'environment' },
        { fps: 12, disableFlip: true },
        (text) => {
          if (done || cancelled) return
          done = true
          if (navigator.vibrate) navigator.vibrate(60)
          onDetectedRef.current(text)
        },
        () => {} // per-frame "nothing found" is normal
      )
      .then(() => {
        if (!cancelled) setStatus('scanning')
        return true
      })
      .catch((err) => {
        if (!cancelled) {
          setError(explain(err))
          setStatus('error')
        }
        return false
      })

    return () => {
      cancelled = true
      started.then((ok) => {
        const stop = ok ? scanner.stop() : Promise.resolve()
        stop.catch(() => {}).then(() => {
          try { scanner.clear() } catch { /* already cleared */ }
        })
      })
    }
  }, [attempt])

  return (
    <div className="scanner">
      <div className={`viewfinder ${status}`}>
        <div id="reader" />
        {status === 'scanning' && (
          <div className="frame" aria-hidden="true">
            <i /><i /><i /><i />
            <span className="laser" />
          </div>
        )}
        {status === 'starting' && <div className="vf-msg"><span className="spinner" />Starting camera…</div>}
        {status === 'error' && (
          <div className="vf-msg error" role="alert">
            <strong>{error.title}</strong>
            <p>{error.body}</p>
            <button className="btn small" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
          </div>
        )}
      </div>
      <p className="hint">
        {status === 'scanning' ? 'Hold the barcode inside the frame' : ' '}
      </p>
      <button className="btn ghost" onClick={onCancel}>Cancel</button>
    </div>
  )
}
