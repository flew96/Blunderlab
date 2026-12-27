const DARK = Array.from({ length: 64 }, (_, i) => i)
  .filter((i) => (Math.floor(i / 8) + i) % 2 === 1)
  .map((i) => `M${i % 8} ${Math.floor(i / 8)}h1v1h-1z`)
  .join('')

export const Squares = () => (
  <svg className="squares" viewBox="0 0 8 8" aria-hidden="true">
    <path d={DARK} />
  </svg>
)
