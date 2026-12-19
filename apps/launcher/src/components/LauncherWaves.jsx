/*
 * Ondas azules decorativas de la portada (esquina superior derecha e inferior
 * izquierda). SVG estático: se pinta una vez y no se anima.
 */
export function WaveTop() {
  return (
    <svg className="launcher-wave launcher-wave-top" viewBox="0 0 1000 420" preserveAspectRatio="xMaxYMin meet" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="alas-wave-top-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d9ebf8" stopOpacity="0.2" />
          <stop offset="1" stopColor="#8cbfe8" stopOpacity="0.75" />
        </linearGradient>
        <linearGradient id="alas-wave-top-b" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6aaee3" stopOpacity="0.15" />
          <stop offset="1" stopColor="#1d6db0" stopOpacity="0.75" />
        </linearGradient>
      </defs>
      <path d="M1000 0H330C500 36 590 150 760 176C880 194 950 250 1000 310Z" fill="url(#alas-wave-top-a)" />
      <path d="M1000 0H590C700 28 770 96 870 116C935 130 972 160 1000 196Z" fill="url(#alas-wave-top-b)" />
      <path d="M352 0C520 42 600 152 762 176C880 194 950 252 1000 312" fill="none" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="2" />
    </svg>
  )
}

// idSuffix: hace únicos los ids de los degradados cuando hay más de una onda en la
// página a la vez (portada + cargadores de pestañas); sin sufijo, ids de siempre.
export function WaveBottom({ idSuffix = '' }) {
  const a = `alas-wave-bottom-a${idSuffix}`
  const b = `alas-wave-bottom-b${idSuffix}`
  return (
    <svg className="launcher-wave launcher-wave-bottom" viewBox="0 0 900 420" preserveAspectRatio="xMinYMax meet" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7db6e6" stopOpacity="0.35" />
          <stop offset="1" stopColor="#2a74b8" stopOpacity="0.7" />
        </linearGradient>
        <linearGradient id={b} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2f7fc4" stopOpacity="0.75" />
          <stop offset="1" stopColor="#0d4f8a" stopOpacity="0.85" />
        </linearGradient>
      </defs>
      <path d="M0 420V140C120 196 210 300 380 330C540 358 680 344 900 420Z" fill={`url(#${a})`} />
      <path d="M0 420V262C140 300 236 372 430 392C570 406 680 404 780 420Z" fill={`url(#${b})`} />
      <path d="M0 140C120 196 210 300 380 330C540 358 680 344 900 420" fill="none" stroke="#ffffff" strokeOpacity="0.65" strokeWidth="2" />
    </svg>
  )
}
