import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { ErrorState, SkeletonMetrics } from '../../components/FeedbackStates';
import { useToast } from '../../components/ToastContext';
import { type Center, ITEM_TYPES, type ItemType, type Shelter } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import { fetchAdminAnalytics } from './analyticsService';

interface AnalyticsPanelProps {
  region: string;
  centers: Center[];
  shelters: Shelter[];
}

const PIPELINE_COLORS: Record<string, string> = {
  OPEN: 'bar-navy',
  CLAIMED: 'bar-amber',
  COLLECTED: 'bar-teal',
  DELIVERED: 'bar-green',
  CANCELLED: 'bar-red',
};

function RingGauge({
  label,
  value,
  sublabel,
  color,
}: {
  label: string;
  value: number;
  sublabel: string;
  color: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const r = 34;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;

  return (
    <div className="ring-card">
      <div className="ring-svg-wrap" aria-hidden="true">
        <svg viewBox="0 0 84 84" className="ring-svg">
          <circle cx="42" cy="42" r={r} className="ring-track" />
          <circle
            cx="42"
            cy="42"
            r={r}
            className="ring-fill"
            style={{
              stroke: color,
              strokeDasharray: circ,
              strokeDashoffset: offset,
            }}
          />
        </svg>
        <span className="ring-value">{clamped.toFixed(0)}%</span>
      </div>
      <div className="ring-meta">
        <strong>{label}</strong>
        <span className="muted-text">{sublabel}</span>
      </div>
    </div>
  );
}

export function AnalyticsPanel({ region, centers, shelters }: AnalyticsPanelProps) {
  const { pushToast } = useToast();
  const [itemType, setItemType] = useState<ItemType | ''>('');
  const [centerId, setCenterId] = useState('');
  const [shelterId, setShelterId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const invalidDateRange = Boolean(from && to && from > to);

  const filters = {
    region,
    ...(itemType ? { itemType } : {}),
    ...(centerId ? { centerId } : {}),
    ...(shelterId ? { shelterId } : {}),
    ...(!invalidDateRange && from ? { from } : {}),
    ...(!invalidDateRange && to ? { to } : {}),
  };

  const analyticsQuery = useQuery({
    queryKey: queryKeys.analytics(filters),
    queryFn: () => fetchAdminAnalytics(filters),
    refetchInterval: 20_000,
    enabled: !invalidDateRange,
  });

  function exportCsv() {
    const data = analyticsQuery.data;
    if (!data) return;
    const rows = [
      ['Type', 'Name', 'Metric1', 'Metric2', 'Metric3', 'Metric4'],
      ...data.centerBreakdown.map((c) => [
        'CENTER',
        c.centerName,
        `received=${c.totalReceived}`,
        `available=${c.availableQty}`,
        `reserved=${c.reservedQty}`,
        `distributed=${c.distributedQty}`,
      ]),
      ...data.shelterBreakdown.map((sh) => [
        'SHELTER',
        sh.shelterName,
        `priority=P${sh.priority}`,
        `requested=${sh.requestedQty}`,
        `fulfilled=${sh.fulfilledQty}`,
        `rate=${sh.fulfillmentPct}%`,
      ]),
    ];
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blanket-run-analytics-${region || 'default'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ tone: 'success', message: 'Exported analytics summary to CSV.' });
  }

  const data = analyticsQuery.data;
  const s = data?.summary;
  const maxItemMetric = Math.max(
    1,
    ...(data?.itemBreakdown ?? []).map((i) => Math.max(i.totalReceived, i.requestedQty)),
  );
  const totalPickups = data
    ? Object.values(data.pickupPipeline).reduce((a, b) => a + b, 0)
    : 0;

  return (
    <section className="card stack-md">
      <div className="card-header">
        <div className="card-title-row">
          <BarChart3 size={19} aria-hidden="true" />
          <h2>Operations Analytics &amp; Fulfillment</h2>
        </div>
        <div className="inline-controls">
          <button
            type="button"
            className="refresh-button"
            disabled={!data}
            onClick={exportCsv}
          >
            <Download size={14} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            className="refresh-button"
            onClick={() => void analyticsQuery.refetch()}
            disabled={analyticsQuery.isFetching || invalidDateRange}
          >
            <RefreshCw
              size={14}
              className={analyticsQuery.isFetching ? 'spin' : undefined}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="form-grid">
        <label className="field">
          <span>Item Category</span>
          <select value={itemType} onChange={(e) => setItemType(e.target.value as ItemType | '')}>
            <option value="">All Categories</option>
            {ITEM_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Collection Center</span>
          <select value={centerId} onChange={(e) => setCenterId(e.target.value)}>
            <option value="">All Centers</option>
            {centers.map((c) => (
              <option key={c.centerId} value={c.centerId}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Shelter</span>
          <select value={shelterId} onChange={(e) => setShelterId(e.target.value)}>
            <option value="">All Shelters</option>
            {shelters.map((sh) => (
              <option key={sh.shelterId} value={sh.shelterId}>
                {sh.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Pickup From</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="field">
          <span>Pickup To</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      {invalidDateRange && (
        <div className="status-banner status-error" role="alert">
          <span>Pickup From date cannot be later than Pickup To date.</span>
        </div>
      )}

      {analyticsQuery.isError ? (
        <ErrorState
          title="Unable to load live analytics"
          message={
            analyticsQuery.error instanceof Error
              ? analyticsQuery.error.message
              : 'Network or server error.'
          }
          onRetry={() => void analyticsQuery.refetch()}
        />
      ) : analyticsQuery.isLoading || !s || !data ? (
        <SkeletonMetrics count={3} />
      ) : (
        <>
          <div className="ring-grid">
            <RingGauge
              label="Fulfillment Rate"
              value={s.fulfillmentPct}
              sublabel={`${s.fulfilledDemandQty} of ${s.totalDemandQty} units delivered`}
              color="#15803d"
            />
            <RingGauge
              label="Allocation Efficiency"
              value={s.allocationEfficiencyPct}
              sublabel={`${s.allocatedDemandQty} allocated · ${s.availableQty} idle`}
              color="#0f766e"
            />
            <RingGauge
              label="Delivery Completion"
              value={s.deliveryCompletionPct}
              sublabel={
                s.avgDeliveryHours !== null && s.avgDeliveryHours > 0
                  ? `${s.completedDeliveries} completed · avg ${s.avgDeliveryHours}h`
                  : `${s.completedDeliveries} completed · ${s.activePickups} active`
              }
              color="#ff9900"
            />
          </div>

          <div className="two-col-grid">
            <div className="analytics-subcard">
              <h3>Item-Wise Supply vs Demand</h3>
              <div className="stack-md">
                {data.itemBreakdown.map((item) => {
                  const supplyPct = Math.round((item.totalReceived / maxItemMetric) * 100);
                  const demandPct = Math.round((item.requestedQty / maxItemMetric) * 100);
                  const fulfilledPct = Math.round((item.fulfilledQty / maxItemMetric) * 100);
                  return (
                    <div key={item.itemType} className="bar-group">
                      <div className="bar-label-row">
                        <strong>{item.itemType}</strong>
                        <span className="muted-text tabular-nums">
                          {item.totalReceived} supply ({item.availableQty} avail) · {item.requestedQty}{' '}
                          demand · {item.fulfilledQty} delivered
                        </span>
                      </div>
                      <div className="bar-track" title={`Supply: ${item.totalReceived}`}>
                        <div className="bar-fill bar-navy" style={{ width: `${supplyPct}%` }} />
                      </div>
                      <div className="bar-track" title={`Demand: ${item.requestedQty}`}>
                        <div className="bar-fill bar-amber" style={{ width: `${demandPct}%` }} />
                      </div>
                      <div className="bar-track" title={`Fulfilled: ${item.fulfilledQty}`}>
                        <div className="bar-fill bar-green" style={{ width: `${fulfilledPct}%` }} />
                      </div>
                    </div>
                  );
                })}
                <div className="map-legend">
                  <span className="legend-item">
                    <span className="legend-dot dot-center" /> Received
                  </span>
                  <span className="legend-item">
                    <span className="legend-dot dot-shelter" /> Demand
                  </span>
                  <span className="legend-item">
                    <span className="legend-dot dot-volunteer" /> Fulfilled
                  </span>
                </div>
              </div>
            </div>

            <div className="analytics-subcard">
              <h3>Pickup Pipeline Breakdown</h3>
              {totalPickups === 0 ? (
                <p className="muted-text">No pickups match the selected filters.</p>
              ) : (
                <div className="stack-sm">
                  {(['OPEN', 'CLAIMED', 'COLLECTED', 'DELIVERED', 'CANCELLED'] as const).map(
                    (status) => {
                      const count = data.pickupPipeline[status];
                      const pct = Math.round((count / totalPickups) * 100);
                      return (
                        <div key={status} className="bar-group">
                          <div className="bar-label-row">
                            <span className="pipeline-label">{status}</span>
                            <span className="tabular-nums">
                              <strong>{count}</strong> ({pct}%)
                            </span>
                          </div>
                          <div className="bar-track">
                            <div
                              className={`bar-fill ${PIPELINE_COLORS[status] ?? 'bar-navy'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    },
                  )}
                  <div className="pipeline-footer muted-text">
                    Total written-off stock: <strong>{s.writtenOffQty}</strong> units · Unfulfilled
                    demand: <strong>{s.unfulfilledDemandQty}</strong> units
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="two-col-grid">
            <div className="analytics-subcard">
              <h3>Center-Wise Stock Distribution</h3>
              {data.centerBreakdown.length === 0 ? (
                <p className="muted-text">No centers registered in region.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table tabular-nums">
                    <thead>
                      <tr>
                        <th scope="col">Center</th>
                        <th scope="col">Received</th>
                        <th scope="col">Avail</th>
                        <th scope="col">Res / Transit</th>
                        <th scope="col">Delivered</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.centerBreakdown.map((c) => (
                        <tr key={c.centerId}>
                          <td>
                            <strong>{c.centerName}</strong>
                          </td>
                          <td>{c.totalReceived}</td>
                          <td className="text-success">{c.availableQty}</td>
                          <td>
                            {c.reservedQty} / {c.inTransitQty}
                          </td>
                          <td>{c.distributedQty}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="analytics-subcard">
              <h3>Shelter-Wise Demand Fulfillment</h3>
              {data.shelterBreakdown.length === 0 ? (
                <p className="muted-text">No shelters registered in region.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table tabular-nums">
                    <thead>
                      <tr>
                        <th scope="col">Shelter</th>
                        <th scope="col">Requested</th>
                        <th scope="col">Fulfilled</th>
                        <th scope="col">Remaining</th>
                        <th scope="col">Progress</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.shelterBreakdown.map((sh) => (
                        <tr key={sh.shelterId}>
                          <td>
                            <strong>{sh.shelterName}</strong>{' '}
                            <span className="muted-text">(P{sh.priority})</span>
                          </td>
                          <td>{sh.requestedQty}</td>
                          <td className="text-success">{sh.fulfilledQty}</td>
                          <td>{sh.unfulfilledQty}</td>
                          <td>
                            <div className="mini-progress-cell">
                              <div className="bar-track" style={{ minWidth: '58px' }}>
                                <div
                                  className="bar-fill bar-green"
                                  style={{ width: `${Math.min(100, sh.fulfillmentPct)}%` }}
                                />
                              </div>
                              <span>{sh.fulfillmentPct}%</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
