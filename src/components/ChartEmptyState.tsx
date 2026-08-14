type ChartEmptyStateProps = {
  title: string
  children: string
}

export function ChartEmptyState({ title, children }: ChartEmptyStateProps) {
  return (
    <div className="chart-empty-state">
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  )
}
