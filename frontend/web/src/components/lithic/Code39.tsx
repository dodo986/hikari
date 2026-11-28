// Code 39 barcode encoding (uppercase letters, digits, -, ., space, $, /, +, %) framed by * stop glyphs.
const CODE39: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  '*': 'nwnnwnwnn',
  '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
}

export interface Code39Props {
  value: string
  height?: number
  className?: string
}

export function Code39({ value, height = 22, className }: Code39Props) {
  const normalized = `*${value.toUpperCase().replace(/[^0-9A-Z-. $/+%]/g, '-')}*`
  const bars: { x: number; w: number }[] = []
  let x = 0
  for (let c = 0; c < normalized.length; c += 1) {
    const pattern = CODE39[normalized[c] ?? '-'] ?? CODE39['-']!
    for (let i = 0; i < pattern.length; i += 1) {
      const width = pattern[i] === 'w' ? 3 : 1
      if (i % 2 === 0) bars.push({ x, w: width })
      x += width
    }
    x += 1
  }

  return (
    <svg
      viewBox={`0 0 ${Math.max(1, x)} ${height}`}
      height={height}
      className={className}
      role="img"
      aria-label={value}
      style={{ display: 'block' }}
    >
      {bars.map((bar, idx) => (
        <rect key={idx} x={bar.x} y={0} width={bar.w} height={height} fill="currentColor" />
      ))}
    </svg>
  )
}
