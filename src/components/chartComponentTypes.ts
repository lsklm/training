import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { ExerciseEntryValue, ExerciseType } from '../trainingData.js'
import type {
  ChartAggregation,
  ChartMetric,
  ChartRange,
  RunningTrendMetric,
  RunningTrendRange,
} from '../appTypes.js'

export type FocusSiblingControl = (
  event: ReactKeyboardEvent<Element>,
  selector: string,
  shouldClick?: boolean,
) => void

export type SummaryChartSeries = {
  key: string
  className: string
  color?: string
  unit: string
  total: number
  bars: Array<{
    date: string
    value: number
    x: number
    y: number
    width: number
    height: number
  }>
}

export type SummaryChartTarget = {
  date: string
  tooltipTitle: string
  distance: number
  runTimeSeconds: number
  x: number
  width: number
}

export type SummaryChartDateLabel = {
  date: string
  label: string
  x: number
}

export type SummarySelectedStat = {
  date: string
  tooltipTitle: string
  distance: number
  runTimeSeconds: number
  centerX: number
  exercises?: Record<string, ExerciseEntryValue>
}

export type RunningTrendPoint = {
  date: string
  label: string
  distance: number
  paceSeconds: number | null
  movingAverageDistance: number
  movingAveragePaceSeconds: number | null
  x: number
  centerX?: number
  hitX?: number
  hitWidth?: number
}

export type RunningTrend = {
  points: RunningTrendPoint[]
  distanceScale: number[]
  paceScale: number[]
  averageDistance: number
  averagePaceSeconds: number | null
  averageDistanceY: number
  averagePaceY: number | null
  distancePath: string
  pacePath: string
  movingAverageDistancePath: string
  movingAveragePacePath: string
  movingAverageWindow: number
  dateLabels: RunningTrendPoint[]
}

export type RunningTrendTarget = RunningTrendPoint & {
  centerX: number
  hitX: number
  hitWidth: number
}

export type SelectedRunningTrendPoint = RunningTrendPoint & {
  centerX: number
}

export type SummaryChartControlsProps = {
  chartRange: ChartRange
  chartAggregation: ChartAggregation
  chartAggregations: Array<{ label: string; value: ChartAggregation }>
  chartRanges: ChartRange[]
  focusSiblingControl: FocusSiblingControl
  setChartAggregation: (aggregation: ChartAggregation) => void
  setChartRange: (range: ChartRange) => void
  setSelectedStatDate: (date: string | null) => void
}

export type SummaryChartLegendProps = {
  chartMetrics: ChartMetric[]
  chartSeries: SummaryChartSeries[]
  visibleMetrics: Record<string, boolean>
  focusSiblingControl: FocusSiblingControl
  toggleMetric: (metricKey: string) => void
}

export type RunningTrendControlsProps = {
  runningTrendMetric: RunningTrendMetric
  runningTrendExerciseOptions: ExerciseType[]
  selectedRunningTrendExerciseKey: string
  runningTrendAggregation: ChartAggregation
  runningTrendRange: RunningTrendRange
  chartAggregations: Array<{ label: string; value: ChartAggregation }>
  includeEmptyRunningPeriods: boolean
  showRunningMovingAverage: boolean
  focusSiblingControl: FocusSiblingControl
  setSelectedRunningTrendDate: (date: string | null) => void
  setSelectedRunningTrendExerciseKey: (exerciseKey: string) => void
  setRunningTrendMetric: (metric: RunningTrendMetric) => void
  setRunningTrendAggregation: (aggregation: ChartAggregation) => void
  setRunningTrendRange: (range: RunningTrendRange) => void
  setIncludeEmptyRunningPeriods: (includeEmptyPeriods: boolean) => void
  setShowRunningMovingAverage: (showMovingAverage: boolean) => void
}
