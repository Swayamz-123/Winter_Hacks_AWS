import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PackagePlus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../../services/apiClient';
import { ITEM_TYPES, type ItemType } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import {
  listCenterInventory,
  receiveDonation,
  writeOffInventory,
} from './inventoryService';

interface InventoryPanelProps {
  centerId: string;
  centerName: string;
  canMutate: boolean;
}

export function InventoryPanel({
  centerId,
  centerName,
  canMutate,
}: InventoryPanelProps) {
  const queryClient = useQueryClient();
  const [itemType, setItemType] = useState<ItemType>('BLANKETS');
  const [quantity, setQuantity] = useState('25');
  const [note, setNote] = useState('');
  const [actionMode, setActionMode] = useState<'receive' | 'writeoff'>('receive');
  const [feedback, setFeedback] = useState<string | null>(null);

  const inventoryQuery = useQuery({
    queryKey: queryKeys.centerInventory(centerId),
    queryFn: () => listCenterInventory(centerId),
    enabled: Boolean(centerId),
  });

  const receiveMutation = useMutation({
    mutationFn: () =>
      receiveDonation(centerId, {
        itemType,
        quantity: Number(quantity),
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: async (data) => {
      setFeedback(
        `Recorded +${quantity} ${data.inventory.itemType}. Available: ${data.inventory.availableQty}.`,
      );
      setNote('');
      await queryClient.invalidateQueries({ queryKey: queryKeys.centerInventory(centerId) });
      await queryClient.invalidateQueries({ queryKey: ['allocations'] });
    },
    onError: (err) => {
      setFeedback(err instanceof ApiError ? err.message : 'Failed to receive donation');
    },
  });

  const writeOffMutation = useMutation({
    mutationFn: () =>
      writeOffInventory(centerId, {
        itemType,
        quantity: Number(quantity),
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: async (data) => {
      setFeedback(
        `Wrote off ${quantity} ${data.inventory.itemType}. Available: ${data.inventory.availableQty}.`,
      );
      setNote('');
      await queryClient.invalidateQueries({ queryKey: queryKeys.centerInventory(centerId) });
      await queryClient.invalidateQueries({ queryKey: ['allocations'] });
    },
    onError: (err) => {
      setFeedback(err instanceof ApiError ? err.message : 'Failed to write off inventory');
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (actionMode === 'receive') {
      receiveMutation.mutate();
    } else {
      if (
        window.confirm(
          `Write off ${quantity} ${itemType} at ${centerName}? This permanently reduces available stock.`,
        )
      ) {
        writeOffMutation.mutate();
      }
    }
  }

  const items = inventoryQuery.data?.inventory ?? [];
  const isBusy = receiveMutation.isPending || writeOffMutation.isPending;

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Inventory Ledger — {centerName}</h2>
          <p className="muted-text">
            Live breakdown of donated, available, reserved, in-transit, and delivered stock.
          </p>
        </div>
      </div>

      {inventoryQuery.isLoading && <p className="status-text">Loading inventory...</p>}

      {items.length === 0 && !inventoryQuery.isLoading ? (
        <p className="muted-text">No inventory recorded for this center yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Total Received</th>
                <th>Available</th>
                <th>Reserved</th>
                <th>In Transit</th>
                <th>Distributed</th>
                <th>Written Off</th>
                <th>Ledger Status</th>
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
                return (
                  <tr key={row.itemType}>
                    <td>
                      <strong>{row.itemType}</strong>
                    </td>
                    <td>{row.totalReceived}</td>
                    <td>
                      <strong style={{ color: '#15803D' }}>{row.availableQty}</strong>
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
              <span>Quantity</span>
              <input
                type="number"
                min={1}
                max={100000}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>

            <label className="field">
              <span>Note (optional)</span>
              <input
                type="text"
                placeholder="Batch / damage reason"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </div>

          <div className="form-actions">
            <button type="submit" className="primary-button" disabled={isBusy}>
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
            {feedback && <span className="feedback-text">{feedback}</span>}
          </div>
        </form>
      )}
    </section>
  );
}
