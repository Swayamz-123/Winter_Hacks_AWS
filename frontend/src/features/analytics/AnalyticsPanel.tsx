import { useQuery } from '@tanstack/react-query';
import { BarChart3, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { MetricCard } from '../../components/MetricCard';
import { type Center, ITEM_TYPES, type ItemType, type Shelter } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import { fetchAdminAnalytics } from './analyticsService';

interface AnalyticsPanelProps {
  region: string;
  centers: Center[];
  shelters: Shelter[];
}

export function AnalyticsPanel({ region, centers, shelters }: AnalyticsPanelProps) {
  const [itemType, setItemType] = useState<ItemType | ''>('');
  const [centerId, setCenterId] = useState('');
  const [shelterId, setShelterId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const filters = {
    region,
    ...(itemType ? { itemType } : {}),
    ...(centerId ? { centerId } : {}),
    ...(shelterId ? { shelterId } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };

  const analyticsQuery = useQuery({
    queryKey: queryKeys.analytics(filters),
    queryFn: () => fetchAdminAnalytics(filters),
    refetchInterval: 15_000,
  });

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
        <button
          type="button"
          className="refresh-button"
          onClick={() => void analyticsQuery.refetch()}
          disabled={analyticsQuery.isFetching}
        >
          <RefreshCw
            size={14}
            className={analyticsQuery.isFetching ? 'spin' : undefined}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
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
          <span>Pickup From Date</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="field">
          <span>Pickup To Date</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      {analyticsQuery.isLoading || !s || !data ? (
        <p className="status-text">Loading live analytics...</p>
      ) : (
        <>
          <div className="metrics-grid">
            <MetricCard label="Received" value={s.totalReceived} hint="Total donated units" />
            <MetricCard label="Available" value={s.availableQty} tone="success" />
            <MetricCard label="Reserved" value={s.reservedQty} tone="warning" />
            <MetricCard label="In Transit" value={s.inTransitQty} tone="warning" />
            <MetricCard label="Distributed" value={s.distributedQty} tone="success" />
            <MetricCard
              label="Written Off"
              value={s.writtenOffQty}
              tone={s.writtenOffQty > 0 ? 'danger' : 'default'}
            />
            <MetricCard label="Total Demand" value={s.totalDemandQty} />
            <MetricCard
              label="Unfulfilled Demand"
              value={s.unfulfilledDemandQty}
              tone={s.unfulfilledDemandQty > 0 ? 'warning' : 'success'}
            />
            <MetricCard
              label="Fulfillment Rate"
              value={`${s.fulfillmentPct}%`}
              tone={s.fulfillmentPct >= 75 ? 'success' : 'warning'}
            />
            <MetricCard
              label="Allocation Efficiency"
              value={`${s.allocationEfficiencyPct}%`}
              hint="Allocated + moved / usable"
            />
            <MetricCard
              label="Active Pickups"
              value={s.activePickups}
              hint={`${data.pickupPipeline.OPEN} open · ${data.pickupPipeline.CLAIMED} claimed · ${data.pickupPipeline.COLLECTED} in transit`}
            />
            <MetricCard
              label="Completed Deliveries"
              value={`${s.completedDeliveries} (${s.deliveryCompletionPct}%)`}
              hint={
                s.avgDeliveryHours !== null
                  ? `${s.deliveredUnits} units · avg ${s.avgDeliveryHours}h`
                  : `${s.deliveredUnits} units delivered`
              }
              tone="success"
            />
          </div>

          <div className="two-col-grid">
            {/* Item-wise supply & demand */}
            <div className="analytics-subcard">
              <h3>Item-Wise Supply vs Demand</h3>
              <div className="stack-sm">
                {data.itemBreakdown.map((item) => {
                  const supplyPct = Math.round((item.totalReceived / maxItemMetric) * 100);
                  const demandPct = Math.round((item.requestedQty / maxItemMetric) * 100);
                  const fulfilledPct = Math.round((item.fulfilledQty / maxItemMetric) * 100);
                  return (
                    <div key={item.itemType} className="bar-group">
                      <div className="bar-label-row">
                        <strong>{item.itemType}</strong>
                        <span className="muted-text">
                          Supply {item.totalReceived} ({item.availableQty} avail) | Demand{' '}
                          {item.requestedQty} ({item.fulfilledQty} fulfilled)
                        </span>
                      </div>
                      <div className="bar-track" title={`Supply: ${item.totalReceived}`}>
                        <div className="bar-fill bar-blue" style={{ width: `${supplyPct}%` }} />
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
                    <span className="legend-dot" style={{ backgroundColor: '#d97706' }} /> Demand
                  </span>
                  <span className="legend-item">
                    <span className="legend-dot dot-volunteer" /> Fulfilled
                  </span>
                </div>
              </div>
            </div>

            {/* Pickup pipeline breakdown */}
            <div className="analytics-subcard">
              <h3>Pickup Pipeline &amp; Completion</h3>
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
                            <span>{status}</span>
                            <span>
                              <strong>{count}</strong> ({pct}%)
                            </span>
                          </div>
                          <div className="bar-track">
                            <div
                              className={`bar-fill ${status === 'DELIVERED' ? 'bar-green' : status === 'CANCELLED' ? 'bar-red' : 'bar-blue'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    },
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="two-col-grid">
            {/* Center-wise inventory distribution */}
            <div className="analytics-subcard">
              <h3>Center-Wise Inventory Distribution</h3>
              {data.centerBreakdown.length === 0 ? (
                <p className="muted-text">No centers in region.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Center</th>
                        <th>Received</th>
                        <th>Avail</th>
                        <th>Res / Transit</th>
                        <th>Dist</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.centerBreakdown.map((c) => (
                        <tr key={c.centerId}>
                          <td>{c.centerName}</td>
                          <td>{c.totalReceived}</td>
                          <td>{c.availableQty}</td>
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

            {/* Shelter-wise demand fulfillment */}
            <div className="analytics-subcard">
              <h3>Shelter-Wise Demand Fulfillment</h3>
              {data.shelterBreakdown.length === 0 ? (
                <p className="muted-text">No shelters in region.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Shelter</th>
                        <th>Requested</th>
                        <th>Fulfilled</th>
                        <th>Unfulfilled</th>
                        <th>Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.shelterBreakdown.map((sh) => (
                        <tr key={sh.shelterId}>
                          <td>
                            {sh.shelterName} (P{sh.priority})
                          </td>
                          <td>{sh.requestedQty}</td>
                          <td>{sh.fulfilledQty}</td>
                          <td>{sh.unfulfilledQty}</td>
                          <td>
                            <strong>{sh.fulfillmentPct}%</strong>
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
