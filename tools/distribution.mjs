const round = value => Math.round(value * 10) / 10

export function distribution(series) {
  const values = series.filter(Number.isFinite).sort((a,b) => a-b)
  const n = values.length
  if (!n) return null
  const median = (values[Math.floor(n/2)] + values[Math.floor((n-1)/2)]) / 2
  return {n, median:round(median), p95:values[Math.ceil(.95*n)-1], min:values[0], max:values.at(-1)}
}
