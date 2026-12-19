import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PackagePlus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ConfirmModal } from '../../components/ConfirmModal';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/FeedbackStates';
import { useToast } from '../../components/ToastContext';
import { ApiError } from '../../services/apiClient';
import { ITEM_TYPES, type ItemType } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import { listCenterInventory, receiveDonation, writeOffInventory } from './inventoryService';

interface InventoryPanelProps {
  centerId: string;
  centerName: string;
  canMutate: boolean;
}

export function InventoryPanel({ centerId, centerName, canMutate }: InventoryPanelProps) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [itemType, setItemType] = useState<ItemType>('BLANKETS');
  const [quantity, setQuantity] = useState('25');
  const [note, setNote] = useState('');
  const [actionMode, setActionMode] = useState<'receive' | 'writeoff'>('receive');
  const [confirmWriteOffQty, setConfirmWriteOffQty] = useState<number | null>(null);

  const inventoryQuery = useQuery({
    queryKey: queryKeys.centerInventory(centerId),
    queryFn: () => listCenterInventory(centerId),
    enabled: Boolean(centerId),
  });

  const receiveMutation = useMutation({
    mutationFn: ({ qty, cat, memo }: { qty: number; cat: ItemType; memo: string }) =>
      receiveDonation(centerId, {
        itemType: cat,
        quantity: qty,
        ...(memo ? { note: memo } : {}),
      }),
    onSuccess: async (data, vars) => {
      setNote('');
      pushToast({
        tone: 'success',
        title: 'Donation Recorded',
        message: `+${vars.qty} ${data.inventory.itemType} at ${centerName} (Available: ${data.inventory.availableQty}).`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.centerInventory(centerId) }),
        queryClient.invalidateQueries({ queryKey: ['allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
        queryClient.invalidateQueries({ queryKey: queryKeys.audits }),
      ]);
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Donation failed',
        message: err instanceof ApiError ? err.message : 'Failed to receive donation.',
      });
    },
  });

  const writeOffMutation = useMutation({
    mutationFn: ({ qty, cat, memo }: { qty: number; cat: ItemType; memo: string }) =>
      writeOffInventory(centerId, {
        itemType: cat,
        quantity: qty,
        ...(memo ? { note: memo } : {}),
      }),
    onSuccess: async (data, vars) => {
      setConfirmWriteOffQty(null);
      setNote('');
      pushToast({
        tone: 'warning',
        title: 'Stock Written Off',
        message: `Wrote off ${vars.qty} ${data.inventory.itemType} (Available: ${data.inventory.availableQty}).`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.centerInventory(centerId) }),
        queryClient.invalidateQueries({ queryKey: ['allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
        queryClient.invalidateQueries({ queryKey: queryKeys.audits }),
      ]);
    },
    onError: (err) => {
      setConfirmWriteOffQty(null);
      pushToast({
        tone: 'error',
        title: 'Write-off failed',
        message: err instanceof ApiError ? err.message : 'Failed to write off inventory.',
      });
    },
  });

  const items = inventoryQuery.data?.inventory ?? [];
  const selectedRow = items.find((i) => i.itemType === itemType);
  const maxWriteOff = selectedRow?.availableQty ?? 0;
  const isBusy = receiveMutation.isPending || writeOffMutation.isPending;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const qty = Math.floor(Number(quantity));
    if (!Number.isFinite(qty) || qty < 1) {
      pushToast({ tone: 'warning', message: 'Enter a whole quantity of at least 1.' });
      return;
    }
    if (actionMode === 'receive') {
      receiveMutation.mutate({ qty, cat: itemType, memo: note.trim() });
    } else {
      if (qty > maxWriteOff) {
        pushToast({
          tone: 'error',
          message: `Cannot write off ${qty} ${itemType}; only ${maxWriteOff} available.`,
        });
        return;
      }
      setConfirmWriteOffQty(qty);
    }
  }

  return (
    <section className="card stack-md">
      <div className="card-header">
        <div>
          <h2>Inventory Ledger — {centerName}</h2>
          <p className="muted-text">
            Every operation keeps{' '}
            <code>total = available + reserved + inTransit + distributed + writtenOff</code>.
          </p>
        </div>
      </div>

      {inventoryQuery.isError ? (
        <ErrorState
          title="Unable to load inventory"
          message={inventoryQuery.error instanceof Error ? inventoryQuery.error.message : undefined}
          onRetry={() => void inventoryQuery.refetch()}
        />
      ) : inventoryQuery.isLoading ? (
        <SkeletonRows rows={3} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<PackagePlus size={26} />}
          title="No donations logged yet"
          description="Use the form below to record the first batch of blankets, jackets, or sweaters."
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table tabular-nums">
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col">Distribution Mix</th>
                <th scope="col">Received</th>
                <th scope="col">Available</th>
                <th scope="col">Reserved</th>
                <th scope="col">In Transit</th>
                <th scope="col">Delivered</th>
                <th scope="col">Written Off</th>
                <th scope="col">Invariant</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const sum =
                  row.availableQty +
                  row.reservedQty +
                  row.inTransitQty +
                  row.distributedQty +
                  row.writtenOffQty;
                const valid = row.totalReceived === sum;
                const denom = Math.max(1, row.totalReceived);
                return (
                  <tr key={row.itemType}>
                    <td>
                      <strong>{row.itemType}</strong>
                    </td>
                    <td>
                      <div
                        className="stacked-bar"
                        title={`Avail ${row.availableQty} · Res ${row.reservedQty} · Transit ${row.inTransitQty} · Dist ${row.distributedQty} · Off ${row.writtenOffQty}`}
                      >
                        <span
                          className="seg-green"
                          style={{ width: `${(row.availableQty / denom) * 100}%` }}
                        />
                        <span
                          className="seg-amber"
                          style={{ width: `${(row.reservedQty / denom) * 100}%` }}
                        />
                        <span
                          className="seg-teal"
                          style={{ width: `${(row.inTransitQty / denom) * 100}%` }}
                        />
                        <span
                          className="seg-navy"
                          style={{ width: `${(row.distributedQty / denom) * 100}%` }}
                        />
                        <span
                          className="seg-red"
                          style={{ width: `${(row.writtenOffQty / denom) * 100}%` }}
                        />
                      </div>
                    </td>
                    <td>{row.totalReceived}</td>
                    <td>
                      <strong className="text-success">{row.availableQty}</strong>
                    </td>
                    <td>{row.reservedQty}</td>
                    <td>{row.inTransitQty}</td>
                    <td>{row.distributedQty}</td>
                    <td>{row.writtenOffQty}</td>
                    <td>
                      <span className={`status-badge ${valid ? 'badge-green' : 'badge-red'}`}>
                        {valid && <CheckCircle2 size={12} aria-hidden="true" />}
                        <span>{valid ? 'Balanced' : 'Check'}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {canMutate && (
        <form onSubmit={handleSubmit} className="inline-form">
          <div className="form-grid">
            <label className="field">
              <span>Operation</span>
              <select
                value={actionMode}
                onChange={(e) => setActionMode(e.target.value as 'receive' | 'writeoff')}
              >
                <option value="receive">Receive Donation</option>
                <option value="writeoff">Write Off Stock</option>
              </select>
            </label>

            <label className="field">
              <span>Category</span>
              <select
                value={itemType}
                onChange={(e) => setItemType(e.target.value as ItemType)}
              >
                {ITEM_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>
                Quantity
                {actionMode === 'writeoff' ? ` (max ${maxWriteOff})` : ''}
              </span>
              <input
                type="number"
                min={1}
                max={actionMode === 'writeoff' ? Math.max(1, maxWriteOff) : 100000}
                step={1}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>

            <label className="field">
              <span>Note (optional)</span>
              <input
                type="text"
                placeholder={actionMode === 'writeoff' ? 'Damage / audit reason' : 'Batch / donor ref'}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </div>

          <div className="form-actions">
            <button
              type="submit"
              className={actionMode === 'writeoff' ? 'danger-solid-button' : 'primary-button'}
              disabled={isBusy || (actionMode === 'writeoff' && maxWriteOff === 0)}
            >
              {actionMode === 'receive' ? (
                <>
                  <PackagePlus size={15} aria-hidden="true" />
                  <span>{isBusy ? 'Saving...' : 'Record Donation'}</span>
                </>
              ) : (
                <>
                  <Trash2 size={15} aria-hidden="true" />
                  <span>{isBusy ? 'Saving...' : 'Write Off Stock'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      <ConfirmModal
        open={confirmWriteOffQty !== null}
        title="Confirm Stock Write-Off"
        tone="danger"
        confirmLabel="Write Off Stock"
        isPending={writeOffMutation.isPending}
        description={
          <>
            Permanently write off{' '}
            <strong>
              {confirmWriteOffQty} {itemType}
            </strong>{' '}
            at <strong>{centerName}</strong>? This reduces available stock immediately and records
            an immutable audit event.
          </>
        }
        onConfirm={() => {
          if (confirmWriteOffQty !== null) {
            writeOffMutation.mutate({
              qty: confirmWriteOffQty,
              cat: itemType,
              memo: note.trim(),
            });
          }
        }}
        onClose={() => setConfirmWriteOffQty(null)}
      />
    </section>
  );
}
