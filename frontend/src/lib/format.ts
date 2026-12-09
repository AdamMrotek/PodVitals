/** 754 -> "12:34", 3725 -> "1:02:05" */
export function clock(totalSec: number): string {
  const wholeSeconds = Math.max(0, Math.floor(totalSec))
  const hours = Math.floor(wholeSeconds / 3600)
  const minutes = Math.floor((wholeSeconds % 3600) / 60)
  const seconds = String(wholeSeconds % 60).padStart(2, '0')
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
  }
  return `${minutes}:${seconds}`
}

/** "Dr. Name (Channel)" -> "Dr. Name": the channel part is too long for lists and sentences. */
export function shortCreatorName(name: string): string {
  return name.replace(/\s*\(.*\)$/, '')
}

export function shortDate(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
