// Barcodes are always text. Never convert them to numbers.

export function cleanBarcode(input) {
  return String(input ?? '').replace(/\s+/g, ' ').trim()
}

// Returns { barcode, product } using the barcode exactly as saved, or null.
export function findProduct(products, input) {
  const code = cleanBarcode(input)
  if (!code || !products) return null

  const candidates = [code, code.toUpperCase()]
  // The same printed barcode can be read as 12 digits (UPC-A) or as 13 digits
  // with a leading 0 (EAN-13), so try the other form when there is no exact match.
  if (/^\d+$/.test(code)) {
    candidates.push('0' + code)
    if (code.startsWith('0')) candidates.push(code.slice(1))
  }
  for (const c of candidates) {
    if (Object.prototype.hasOwnProperty.call(products, c)) {
      return { barcode: c, product: products[c] }
    }
  }
  return null
}

export function formatPrice(value) {
  return Number(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })
}
