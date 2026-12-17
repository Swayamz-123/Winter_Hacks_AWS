import type { ReactNode } from 'react';

interface MetricCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger';
}

export function MetricCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
}: MetricCardProps) {
  return (
    <div className={`metric-card metric-tone-${tone}`}>
      <div className="metric-header">
        <span className="metric-label">{label}</span>
        {icon}
      </div>
      <div className="metric-value">{value}</div>
      {hint && <div className="metric-hint">{hint}</div>}
    </div>
  );
}
