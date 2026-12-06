'use strict'

// Summary statistics of a list of samples. Quantiles use linear
// interpolation. `stddev` is the sample standard deviation.
function stats(xs) {
  const s = [...xs].sort((x, y) => x - y)
  const q = (p) => {
    const i = (s.length - 1) * p
    const lo = Math.floor(i)
    const hi = Math.ceil(i)
    return s[lo] + (s[hi] - s[lo]) * (i - lo)
  }
  const mean = s.reduce((x, y) => x + y, 0) / s.length
  const stddev = Math.sqrt(s.reduce((x, y) => x + (y - mean) ** 2, 0) / Math.max(1, s.length - 1))
  return { n: s.length, mean, median: q(0.5), p95: q(0.95), min: s[0], max: s[s.length - 1], stddev, cv: stddev / mean }
}

module.exports = { stats }
