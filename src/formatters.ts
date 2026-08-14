import {
  calculatePaceSeconds,
  dateKeyFromDate,
  formatDurationSeconds,
  parseEntryDate,
} from './trainingData.js'

export const today = () => dateKeyFromDate(new Date())

export const formatPace = (distanceKm: number, time: string) => {
  const seconds = calculatePaceSeconds(distanceKm, time)

  if (seconds === null) {
    return ''
  }

  return `${formatDurationSeconds(seconds)} /km`
}

export const formatPaceSeconds = (seconds: number) =>
  `${formatDurationSeconds(Math.round(seconds))} /km`

export const formatChartDate = (date: string) => {
  const parsedDate = parseEntryDate(date)
  const day = String(parsedDate.getDate()).padStart(2, '0')
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0')
  return `${day}.${month}`
}

export const formatDate = (date: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(parseEntryDate(date))

export const formatBackupDate = () => today().replaceAll('-', '')

export const formatStatValue = (value: number, unit: string) =>
  `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`

export const formatExerciseSets = (sets?: number[]) =>
  sets && sets.length > 1 ? `Sets: ${sets.join(', ')}` : ''

export const formatChartBarValue = (value: number, unit: string) =>
  unit
    ? value.toLocaleString(undefined, { maximumFractionDigits: 1 })
    : Math.round(value).toLocaleString()
