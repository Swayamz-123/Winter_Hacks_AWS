import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FestivePeek } from '../components/HolidayCheer';
import { TeamAvatarCluster, UserAvatar } from '../components/UserAvatar';
import { useAuth } from '../features/auth/AuthContext';
import { useHealthCheck } from '../hooks/useHealthCheck';
import { ITEM_TYPES, type ItemType, type UserRole } from '../types/domain';

type AssemblyStageId = 'hub' | 'match' | 'dispatch' | 'verify';

const ASSEMBLY_PARTS: Array<{
  id: AssemblyStageId;
  stageClass: string;
  roleLabel: string;
  role: UserRole;
  avatarSeed: string;
  title: string;
  metric: string;
  joinText: string;
}> = [
  {
    id: 'hub',
    stageClass: 'exploded-part-1',
    roleLabel: 'Center Manager',
    role: 'CENTER_MANAGER',
    avatarSeed: 'mgr-1',
    title: 'Collection hub',
    metric: 'Logs donated blankets, jackets, and sweaters into available stock.',
    joinText: 'Available stock',
  },
  {
    id: 'match',
    stageClass: 'exploded-part-2',
    roleLabel: 'Administrator',
    role: 'ADMIN',
    avatarSeed: 'admin-1',
    title: 'Distance match',
    metric: 'Scores shelter requests against stocked hubs using Haversine distance.',
    joinText: 'Reserved bundle',
  },
  {
    id: 'dispatch',
    stageClass: 'exploded-part-3',
    roleLabel: 'Volunteer Driver',
    role: 'VOLUNTEER',
    avatarSeed: 'vol-1',
    title: 'Atomic pickup',
    metric: 'Claims open routes with conditional writes so two drivers never collide.',
    joinText: 'In transit',
  },
  {
    id: 'verify',
    stageClass: 'exploded-part-4',
    roleLabel: 'Shelter Coordinator',
    role: 'SHELTER_COORDINATOR',
    avatarSeed: 'coord-1',
    title: 'Verified receipt',
    metric: 'Confirms delivery photo proof and marks shelter demand fulfilled.',
    joinText: 'Distributed',
  },
];

const SAMPLE_STOCK: Record<ItemType, number> = {
  BLANKETS: 80,
  JACKETS: 54,
  SWEATERS: 65,
};

const ITEM_LABELS: Record<ItemType, string> = {
  BLANKETS: 'Blankets',
  JACKETS: 'Jackets',
  SWEATERS: 'Sweaters',
};

const BATCH_STEPS = [
  {
    id: 'logged',
    label: 'Logged',
    counters: { available: 40, reserved: 0, inTransit: 0, distributed: 0 },
    delta: 'Available +40',
    note: 'Center manager logs 40 incoming blankets at North Depot.',
  },
  {
    id: 'allocated',
    label: 'Allocated',
    counters: { available: 25, reserved: 15, inTransit: 0, distributed: 0 },
    delta: 'Available -15 · Reserved +15',
    note: 'Admin confirms allocation; 15 blankets move to reserved and open a pickup.',
  },
  {
    id: 'collected',
    label: 'Collected',
    counters: { available: 25, reserved: 0, inTransit: 15, distributed: 0 },
    delta: 'Reserved -15 · In Transit +15',
    note: 'Volunteer collects the bundle from the depot dock.',
  },
  {
    id: 'delivered',
    label: 'Delivered',
    counters: { available: 25, reserved: 0, inTransit: 0, distributed: 15 },
    delta: 'In Transit -15 · Distributed +15',
    note: 'Proof uploaded and delivery confirmed at Ridgeview Shelter.',
  },
] as const;

const ROLE_COVERAGE: Array<{
  seed: string;
  role: UserRole;
  title: string;
  owns: string;
  protectedBoundary: string;
}> = [
  {
    seed: 'admin-1',
    role: 'ADMIN',
    title: 'Administrator',
    owns: 'Centers, shelters, allocation approvals, and audit log',
    protectedBoundary: 'Cannot fabricate volunteer collection without pickup state',
  },
  {
    seed: 'mgr-1',
    role: 'CENTER_MANAGER',
    title: 'Center Manager',
    owns: 'Donation intake, write-offs, and outgoing depot pickups',
    protectedBoundary: 'Scoped to assigned collection centers only',
  },
  {
    seed: 'coord-1',
    role: 'SHELTER_COORDINATOR',
    title: 'Shelter Coordinator',
    owns: 'Item demand quantities, priority updates, and receipt proof review',
    protectedBoundary: 'Over-allocations flag for admin review instead of silent loss',
  },
  {
    seed: 'vol-1',
    role: 'VOLUNTEER',
    title: 'Volunteer Driver',
    owns: 'Open route discovery, atomic claim, collection, and S3 delivery proof',
    protectedBoundary: 'Stale claims fail cleanly via DynamoDB version checks',
  },
];

export function HomePage() {
  const { user } = useAuth();
  const { data, isLoading, isError } = useHealthCheck();

  const [selectedStage, setSelectedStage] = useState<AssemblyStageId>('match');
  const [simItem, setSimItem] = useState<ItemType>('BLANKETS');
  const [simRequested, setSimRequested] = useState(45);
  const [simPriority, setSimPriority] = useState<1 | 2 | 3>(1);
  const [batchStepIndex, setBatchStepIndex] = useState(1);
  const [conflictTested, setConflictTested] = useState(false);

  const hubAvailable = SAMPLE_STOCK[simItem];
  const matchedQty = Math.min(simRequested, hubAvailable);
  const remainingAvailable = hubAvailable - matchedQty;
  const unmetQty = Math.max(0, simRequested - matchedQty);
  const activeBatch = BATCH_STEPS[batchStepIndex];
  const activePart = ASSEMBLY_PARTS.find((p) => p.id === selectedStage) ?? ASSEMBLY_PARTS[1];

  function resetSimulation() {
    setSimItem('BLANKETS');
    setSimRequested(45);
    setSimPriority(1);
  }

  return (
    <div className="home-flow-page">
      {/* Section 1: Opening (`.ts-exploded`) */}
      <section className="ts-exploded" aria-label="Blanket Run overview">
        <div className="work" role="group" aria-label="Winter relief workflow stages">
          {ASSEMBLY_PARTS.map((part) => {
            const isActive = part.id === selectedStage;
            return (
              <button
                key={part.id}
                type="button"
                className={`exploded-part ${part.stageClass} festive-host`}
                data-active={isActive}
                data-stage={part.id}
                aria-pressed={isActive}
                onClick={() => setSelectedStage(part.id)}
              >
                <FestivePeek seed={part.id} compact />
                <div className="exploded-part-head">
                  <span className="exploded-part-role">{part.roleLabel}</span>
                  <UserAvatar
                    name={part.avatarSeed}
                    role={part.role}
                    size={36}
                    shape="squircle"
                    interactive
                  />
                </div>
                <div>
                  <h2 className="exploded-part-title">{part.title}</h2>
                  <p className="exploded-part-metric">{part.metric}</p>
                </div>
                <div className="exploded-part-foot">
                  <span className="exploded-join-seam">
                    <span className="exploded-join-dot" aria-hidden="true" />
                    <span>{part.joinText}</span>
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <h1 className="title">Warmth, where it is needed.</h1>

        <p className="context">
          Coordinate winter relief inventory, distance-scored shelter matching, and conflict-free
          volunteer deliveries. Selected stage: <strong>{activePart.title}</strong>.
        </p>

        <div className="action">
          <Link className="ts-button festive-host" to={user ? '/dashboard' : '/login'}>
            <FestivePeek kind="gift" slot="right" compact />
            <span>{user ? 'Open workspace' : 'Sign in'}</span>
          </Link>
          <Link className="home-inline-link" to="/status">
            Service status
          </Link>
          <span className="home-live-status" role="status">
            <span
              className={`status-dot ${isError ? 'status-dot-err' : data ? 'status-dot-ok' : ''}`}
              aria-hidden="true"
            />
            <span>
              {isLoading
                ? 'Checking service…'
                : isError
                  ? 'API offline locally'
                  : `${data?.service ?? 'API'} · ${data?.status ?? 'healthy'}`}
            </span>
          </span>
        </div>
      </section>

      {/* Sections 2–8: Story Flow (`.ts-flow`) */}
      <div className="ts-flow">
        {/* Section 2: Problem (`piece-2`) */}
        <div className="piece-2">
          <div className="work flow-panel-muted">
            <span className="sample-tag">Sample · Before match</span>
            <div className="seam-view-head">
              <h2 className="seam-view-title">Idle stock and unmet shelter</h2>
            </div>
            <div className="seam-route-diagram">
              <div className="seam-row">
                <div className="seam-row-meta">
                  <strong>North Depot</strong>
                  <span>80 blankets sitting in available stock</span>
                </div>
                <span className="status-badge badge-gray">Unallocated</span>
              </div>
              <div className="seam-row">
                <div className="seam-row-meta">
                  <strong>Ridgeview Shelter</strong>
                  <span>45 blankets requested (Priority 1)</span>
                </div>
                <span className="status-badge badge-amber">UNMET</span>
              </div>
            </div>
          </div>

          <p className="context">
            Without shared visibility, winter donations wait at one depot while nearby shelters
            record unmet demand.
          </p>

          <div className="other flow-panel festive-host">
            <FestivePeek kind="gift" slot="right" />
            <span className="sample-tag">Sample · After Haversine match</span>
            <div className="seam-view-head">
              <h2 className="seam-view-title">Scored pickup route</h2>
            </div>
            <div className="seam-route-diagram">
              <div className="seam-row seam-row-matched">
                <div className="seam-row-meta">
                  <strong>North Depot → Ridgeview Shelter</strong>
                  <span>9.4 km · 45 blankets reserved atomically</span>
                </div>
                <span className="status-badge badge-green">OPEN</span>
              </div>
              <div className="seam-row">
                <div className="seam-row-meta">
                  <strong>Volunteer dispatch</strong>
                  <span>Ready for first driver claim with delivery proof</span>
                </div>
                <UserAvatar name="vol-1" role="VOLUNTEER" size={28} interactive />
              </div>
            </div>
          </div>

          <p className="second">
            Haversine scoring pairs the nearest stocked hub with high-priority demand before opening
            a single pickup task.
          </p>
        </div>

        {/* Section 3: Interactive Workbench (`piece-3`) */}
        <section className="piece-3" aria-labelledby="workbench-heading">
          <h2 id="workbench-heading" className="heading">
            Test an allocation match
          </h2>

          <div className="work flow-panel festive-host">
            <FestivePeek kind="cap" slot="left" />
            <span className="sample-tag">Sample simulation · North Depot to Ridgeview Shelter</span>
            <div className="workbench-grid">
              <div className="workbench-controls">
                <div>
                  <span className="field-label-row" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                    Item type
                  </span>
                  <div className="choice-pill-group" style={{ marginTop: '0.45rem' }}>
                    {ITEM_TYPES.map((type) => (
                      <button
                        key={type}
                        type="button"
                        className="choice-pill"
                        aria-pressed={simItem === type}
                        onClick={() => setSimItem(type)}
                      >
                        {ITEM_LABELS[type]}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="field">
                  <span>
                    Shelter request quantity:{' '}
                    <strong className="tabular-nums">{simRequested}</strong>
                  </span>
                  <input
                    type="range"
                    className="workbench-range"
                    min={10}
                    max={80}
                    step={5}
                    value={simRequested}
                    onChange={(e) => setSimRequested(Number(e.target.value))}
                  />
                </label>

                <div>
                  <span className="field-label-row" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                    Shelter priority
                  </span>
                  <div className="choice-pill-group" style={{ marginTop: '0.45rem' }}>
                    {([1, 2, 3] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        className="choice-pill"
                        aria-pressed={simPriority === p}
                        onClick={() => setSimPriority(p)}
                      >
                        Priority {p}
                      </button>
                    ))}
                    <button type="button" className="ghost-button" onClick={resetSimulation}>
                      Reset sample
                    </button>
                  </div>
                </div>
              </div>

              <div className="workbench-output" aria-live="polite">
                <div className="workbench-ledger-row">
                  <div className="workbench-stat">
                    <span className="workbench-stat-label">Hub available</span>
                    <span className="workbench-stat-val">{remainingAvailable}</span>
                  </div>
                  <div className="workbench-stat">
                    <span className="workbench-stat-label">Reserved pickup</span>
                    <span className="workbench-stat-val">{matchedQty}</span>
                  </div>
                  <div className="workbench-stat">
                    <span className="workbench-stat-label">Unmet demand</span>
                    <span className="workbench-stat-val">{unmetQty}</span>
                  </div>
                </div>

                <div className="workbench-courier-strip">
                  <div className="workbench-courier-person">
                    <UserAvatar
                      name={`vol-p${simPriority}`}
                      role="VOLUNTEER"
                      size={34}
                      interactive
                    />
                    <div className="seam-row-meta">
                      <strong>
                        {matchedQty} {ITEM_LABELS[simItem].toLowerCase()} · 9.4 km route
                      </strong>
                      <span>
                        Priority {simPriority} match ·{' '}
                        {unmetQty > 0
                          ? `${unmetQty} units queued for next hub`
                          : 'Demand fully covered'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="action">
            <Link className="ts-button ts-button-teal" to={user ? '/dashboard' : '/login'}>
              {user ? 'Open live allocations' : 'Sign in to allocate'}
            </Link>
          </div>
        </section>

        {/* Section 4: Precision (`piece-4`) */}
        <div className="piece-4">
          <div className="work flow-panel festive-host">
            <FestivePeek kind="gift" slot="center" />
            <span className="sample-tag">Sample batch · 40 blankets across four counters</span>
            <div className="choice-pill-group" style={{ marginBottom: '1rem' }}>
              {BATCH_STEPS.map((step, index) => (
                <button
                  key={step.id}
                  type="button"
                  className="choice-pill"
                  aria-pressed={batchStepIndex === index}
                  onClick={() => setBatchStepIndex(index)}
                >
                  {step.label}
                </button>
              ))}
            </div>
            <div className="precision-stages">
              <div
                className={`precision-cell ${batchStepIndex === 0 ? 'precision-cell-active' : ''}`}
              >
                <span className="precision-cell-label">Available</span>
                <span className="precision-cell-num">{activeBatch.counters.available}</span>
              </div>
              <div
                className={`precision-cell ${batchStepIndex === 1 ? 'precision-cell-active' : ''}`}
              >
                <span className="precision-cell-label">Reserved</span>
                <span className="precision-cell-num">{activeBatch.counters.reserved}</span>
              </div>
              <div
                className={`precision-cell ${batchStepIndex === 2 ? 'precision-cell-active' : ''}`}
              >
                <span className="precision-cell-label">In transit</span>
                <span className="precision-cell-num">{activeBatch.counters.inTransit}</span>
              </div>
              <div
                className={`precision-cell ${batchStepIndex === 3 ? 'precision-cell-active' : ''}`}
              >
                <span className="precision-cell-label">Distributed</span>
                <span className="precision-cell-num">{activeBatch.counters.distributed}</span>
              </div>
            </div>
          </div>

          <div className="other flow-panel-muted">
            <span className="sample-tag">Unit delta</span>
            <strong className="tabular-nums" style={{ fontSize: '1.08rem' }}>
              {activeBatch.delta}
            </strong>
          </div>

          <p className="context">{activeBatch.note}</p>
        </div>

        {/* Section 5: Coverage (`piece-5`) */}
        <section className="piece-5" aria-labelledby="roles-heading">
          <h2 id="roles-heading" className="heading">
            Four roles, one ledger
          </h2>

          <div className="records flow-panel">
            <div className="table-wrap">
              <table className="editorial-table editorial-table-stack">
                <thead>
                  <tr>
                    <th scope="col">Role</th>
                    <th scope="col">What they update</th>
                    <th scope="col">What stays protected</th>
                  </tr>
                </thead>
                <tbody>
                  {ROLE_COVERAGE.map((row) => (
                    <tr key={row.role}>
                      <td data-label="Role">
                        <span className="role-cell-identity">
                          <UserAvatar
                            name={row.seed}
                            role={row.role}
                            size={32}
                            shape="squircle"
                            interactive
                          />
                          <strong>{row.title}</strong>
                        </span>
                      </td>
                      <td data-label="Updates">{row.owns}</td>
                      <td data-label="Protected" className="muted-text">
                        {row.protectedBoundary}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Section 6: Edge Case (`piece-6`) */}
        <section className="piece-6" aria-labelledby="conflict-heading">
          <h2 id="conflict-heading" className="heading">
            What happens when two volunteers claim the same pickup at once?
          </h2>

          <div className="context">
            <p>
              Every pickup stores a version number and status precondition. Only the first
              transaction commits; the second sees the updated state and gets a clean conflict
              notice instead of a double dispatch.
            </p>

            <div className="conflict-preview-card festive-host">
              <FestivePeek kind="cap" slot="right" compact />
              <span className="sample-tag" style={{ marginBottom: 0 }}>
                Sample conflict check · Pickup v1
              </span>
              <div className="inline-controls">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setConflictTested((prev) => !prev)}
                >
                  {conflictTested ? 'Reset check' : 'Try concurrent claim'}
                </button>
              </div>
              {conflictTested ? (
                <div className="conflict-preview-result conflict-blocked" role="status">
                  <strong>Volunteer B rejected (409 Conflict):</strong> version 1 already claimed
                  by Volunteer A. Draft route list refreshes without altering stock.
                </div>
              ) : (
                <div className="conflict-preview-result conflict-ok" role="status">
                  <strong>Route OPEN (version 1):</strong> available for the first volunteer to
                  claim atomically.
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Section 7: Real Surface (`piece-7`) */}
        <div className="piece-7">
          <div className="work flow-panel festive-host">
            <FestivePeek kind="gift" slot="left" />
            <div className="readiness-grid">
              <div className="stack-sm">
                <h2 className="seam-view-title">Live service readiness</h2>
                <p className="muted-text">
                  {isLoading
                    ? 'Checking the live Blanket Run API health endpoint...'
                    : isError
                      ? 'The API server is not reachable yet from this browser session. Start the backend or check configuration on the status page.'
                      : `Connected to ${data?.service ?? 'Blanket Run API'} (${data?.status ?? 'healthy'}).`}
                </p>
                <div className="inline-controls">
                  <Link className="ghost-button" to="/status">
                    Inspect status details
                  </Link>
                </div>
              </div>

              <div className="readiness-team-box">
                <span className="sample-tag" style={{ marginBottom: 0 }}>
                  Demo dispatch team
                </span>
                <TeamAvatarCluster
                  names={['admin-1', 'mgr-1', 'coord-1', 'vol-1', 'vol-2']}
                  size={36}
                  max={5}
                />
                <span className="muted-text" style={{ fontSize: '0.82rem' }}>
                  Deterministic winter avatars powered by @winkfold/avatars.
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 8: Output / Close (`piece-8`) */}
        <section className="piece-8" aria-labelledby="closing-heading">
          <h2 id="closing-heading" className="heading">
            Coordinate the next winter run
          </h2>
          <p className="context">
            Sign in with a local demo role or Cognito account to manage hub inventory, score
            allocations, or claim open routes.
          </p>
          <div className="action">
            <Link className="ts-button" to={user ? '/dashboard' : '/login'}>
              {user ? 'Open workspace' : 'Sign in'}
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
