import type { ReactNode } from 'react';
import { FestivePeek } from './HolidayCheer';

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
    <div className={`metric-card metric-tone-${tone} festive-host`}>
      <FestivePeek seed={`metric-${label}`} compact />
      <div className="metric-header">
        <span className="metric-label">{label}</span>
        {icon}
      </div>
      <div className="metric-value">{value}</div>
      {hint && <div className="metric-hint">{hint}</div>}
    </div>
  );
}
