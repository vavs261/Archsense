/** Convert HSB (h: 0-360, s: 0-100, b: 0-100) to hex string */
export function hsbToHex(h: number, s: number, b: number): string {
  const sn = s / 100
  const bn = b / 100
  const c = bn * sn
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = bn - c

  let r = 0, g = 0, bl = 0
  if (h < 60) { r = c; g = x; bl = 0 }
  else if (h < 120) { r = x; g = c; bl = 0 }
  else if (h < 180) { r = 0; g = c; bl = x }
  else if (h < 240) { r = 0; g = x; bl = c }
  else if (h < 300) { r = x; g = 0; bl = c }
  else { r = c; g = 0; bl = x }

  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`
}

/** Convert hex to RGB */
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ]
}

/** Convert RGB to CIELAB */
function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  // RGB to XYZ
  let rn = r / 255, gn = g / 255, bn = b / 255
  rn = rn > 0.04045 ? Math.pow((rn + 0.055) / 1.055, 2.4) : rn / 12.92
  gn = gn > 0.04045 ? Math.pow((gn + 0.055) / 1.055, 2.4) : gn / 12.92
  bn = bn > 0.04045 ? Math.pow((bn + 0.055) / 1.055, 2.4) : bn / 12.92

  const x = (rn * 0.4124 + gn * 0.3576 + bn * 0.1805) / 0.95047
  const y = (rn * 0.2126 + gn * 0.7152 + bn * 0.0722) / 1.00000
  const z = (rn * 0.0193 + gn * 0.1192 + bn * 0.9505) / 1.08883

  const f = (t: number) => t > 0.008856 ? Math.pow(t, 1 / 3) : 7.787 * t + 16 / 116
  const fx = f(x), fy = f(y), fz = f(z)

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

/**
 * Calculate color similarity score (0-1) using CIEDE2000 simplified.
 * 1 = identical, 0 = maximally different.
 */
export function colorScore(hex1: string, hex2: string): number {
  const [r1, g1, b1] = hexToRgb(hex1)
  const [r2, g2, b2] = hexToRgb(hex2)
  const [l1, a1, b1Lab] = rgbToLab(r1, g1, b1)
  const [l2, a2, b2Lab] = rgbToLab(r2, g2, b2)

  const deltaE = Math.sqrt(
    Math.pow(l1 - l2, 2) + Math.pow(a1 - a2, 2) + Math.pow(b1Lab - b2Lab, 2)
  )

  // Max deltaE is roughly 140 for opposite colors
  // Map to 0-1 score with a curve that's generous for close matches
  const score = Math.max(0, 1 - deltaE / 100)
  return Math.round(score * 100) / 100
}
