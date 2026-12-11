'use client';
import { useEffect, useState } from 'react';
import { useToast } from '@/components/ui/toast';

type Branch = { id: string; name: string };
type Marketplace = { balance: number; rewards: any[]; redemptions: any[] };
export function RewardsMarketplace({ branches }: { branches: Branch[] }) {
  const [data, setData] = useState<Marketplace | null>(null);
  const [loadError, setLoadError] = useState('');
  const [branch, setBranch] = useState(branches[0]?.id ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const { toast } = useToast();

  async function load() {
    setLoadError('');
    try {
      const response = await fetch('/api/v1/salon/customer/rewards', { cache: 'no-store' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error?.message ?? 'Rewards could not be loaded.');
      setData(result.data);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Rewards could not be loaded. Please try again.');
    }
  }
  useEffect(() => { void load(); }, []);

  async function redeem(id: string) {
    if (busy || !branch) return;
    setBusy(id);
    try {
      const response = await fetch('/api/v1/salon/customer/rewards', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rewardId: id, branchId: branch })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast(result.error?.message ?? 'Reward redemption failed.', 'error');
        return;
      }
      toast('Reward request submitted. Check your in-app notifications.');
      await load();
    } catch {
      toast('Network error. Your reward request could not be submitted.', 'error');
    } finally {
      setBusy(null);
    }
  }

  if (loadError && !data) return <div className="card space-y-3"><p role="alert" className="text-sm text-danger">{loadError}</p><button type="button" className="btn-ghost" onClick={() => void load()}>Try again</button></div>;
  if (!data) return <p className="card text-sm text-muted">Loading rewards…</p>;
  const available = (data.rewards ?? []).filter((reward: any) => !reward.branch_id || reward.branch_id === branch);

  return <div className="space-y-6">
    <section className="card flex flex-wrap items-center justify-between gap-3">
      <div><p className="label">Available points</p><p className="text-2xl font-semibold" aria-live="polite">{data.balance}</p></div>
      <label className="text-sm">Collection branch
        <select className="field mt-1" value={branch} onChange={e => setBranch(e.target.value)} disabled={!branches.length}>
          {branches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
    </section>
    <section>
      <h2 className="label mb-3">Rewards catalogue</h2>
      {!available.length ? <p className="card text-sm text-muted">No rewards are currently available at this branch.</p> : <div className="grid gap-3 sm:grid-cols-2">
        {available.map((reward: any) => {
          const outOfStock = reward.stock_limit !== null && reward.redeemed_count >= reward.stock_limit;
          const cannotRedeem = data.balance < reward.points_cost || outOfStock || !branch || busy !== null;
          return <article key={reward.id} className="card">
            <p className="font-semibold">{reward.title}</p><p className="mt-1 text-sm text-muted">{reward.description}</p>
            <div className="mt-3 flex items-center justify-between gap-2">
              <strong>{reward.points_cost} points</strong>
              <button type="button" className="btn-ghost btn-sm" disabled={cannotRedeem} onClick={() => void redeem(reward.id)}>
                {busy === reward.id ? 'Submitting…' : outOfStock ? 'Out of stock' : data.balance < reward.points_cost ? 'Not enough points' : 'Redeem'}
              </button>
            </div>
          </article>;
        })}
      </div>}
    </section>
    <section>
      <h2 className="label mb-3">Your redemptions</h2>
      {!data.redemptions?.length ? <p className="card text-sm text-muted">You have not redeemed a reward yet.</p> : <div className="space-y-2">
        {data.redemptions.map((reward: any) => <article key={reward.id} className="card flex flex-wrap justify-between gap-3">
          <div><p className="font-medium">{reward.salon_reward_catalog?.title ?? 'Reward'}</p><p className="text-xs text-muted">{reward.points_debited} points · {reward.status} · {new Date(reward.created_at).toLocaleDateString('en-KE')}</p></div>
          <p className="font-mono text-sm">Code: {reward.redemption_code}</p>
        </article>)}
      </div>}
    </section>
    <p className="text-xs text-muted">Redemptions are requests until approved by the branch. Points are returned if the salon rejects a request.</p>
  </div>;
}
