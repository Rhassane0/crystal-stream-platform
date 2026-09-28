"use client";

import "./admin.css";

import { createBrowserClient } from "@supabase/ssr";
import { useCallback, useEffect, useMemo, useState } from "react";

type Overview = {
  panel: { connected: boolean; credits: number | null; enabled: boolean | null; bouquets: { id: string; name: string }[] };
  plans: { code: string; name_en: string; duration_days: number; is_active: boolean; amount_minor: string | null; currency: string | null; duration_months: number | null; bouquet_id: string | null }[];
  totals: { activeSubscriptions: number; completedPanelLines: number };
  orders: { id: string; status: string; customer_email: string; currency: string; amount_minor: number; created_at: string; plan_name: string }[];
  subscriptions: { id: string; status: string; user_id: string; ends_at: string; plan_name: string }[];
  provisioning: { order_id: string; status: string; created_at: string }[];
};

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002";

export default function Home() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [planMessage, setPlanMessage] = useState("");
  const [planDraft, setPlanDraft] = useState({ code: "", nameEn: "", nameAr: "", months: 1, bouquetId: "", amount: "", currency: "" });
  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    return url && key ? createBrowserClient(url, key) : null;
  }, []);

  const refresh = useCallback(async () => {
    if (!supabase) { setError("Supabase authentication is not configured."); setLoading(false); return; }
    setLoading(true);
    setError("");
    try {
      const { data } = await supabase.auth.getSession();
      setSignedIn(Boolean(data.session));
      if (!data.session) { setOverview(null); return; }
      const response = await fetch(`${apiUrl}/v1/admin/overview`, {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
        cache: "no-store",
      });
      if (!response.ok) {
        setOverview(null);
        throw new Error(response.status === 403 ? "This account is not authorized for +Nova admin." : "Unable to load the admin overview.");
      }
      setOverview((await response.json()) as Overview);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load the admin overview.");
    } finally { setLoading(false); }
  }, [supabase]);

  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setError("");
    setLoading(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    setPassword("");
    if (signInError) { setError(signInError.message); setLoading(false); return; }
    await refresh();
  }

  async function signOut() {
    await supabase?.auth.signOut();
    setSignedIn(false);
    setOverview(null);
    setError("");
  }

  async function savePlan(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setPlanMessage("");
    const { data } = await supabase.auth.getSession();
    if (!data.session) { setPlanMessage("Sign in again before saving a plan."); return; }
    const response = await fetch(`${apiUrl}/v1/admin/plans`, {
      method: "POST",
      headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ code: planDraft.code, nameEn: planDraft.nameEn, nameAr: planDraft.nameAr,
        months: planDraft.months, bouquetId: planDraft.bouquetId,
        amountMinor: Math.round(Number(planDraft.amount) * 100), currency: planDraft.currency.toUpperCase() }),
    });
    if (!response.ok) { setPlanMessage("Plan was not saved. Check the fields and panel package."); return; }
    setPlanMessage("Plan saved. Checkout appears only when panel test checkout is enabled on the API.");
    await refresh();
  }

  return <main className="admin-shell">
    <header className="admin-header"><div><span className="brand">+NOVA<span> / ADMIN</span></span><p>Operations console</p></div>{signedIn && <button onClick={() => void signOut()}>Sign out</button>}</header>
    {!signedIn ? <section className="login-card"><span className="eyebrow">PRIVATE ACCESS</span><h1>Sign in to +Nova admin</h1><p>Use your authorized +Nova account to review customer orders and panel status.</p><form onSubmit={(event) => void signIn(event)}><label>Email<input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label><button disabled={loading || !supabase} type="submit">Sign in</button></form></section> : <>
      <div className="heading"><div><span className="eyebrow">OVERVIEW</span><h1>Subscriptions &amp; panel</h1><p>Customer records stay in +Nova. Neo4K provides the upstream packages and lines.</p></div><button onClick={() => void refresh()} disabled={loading}>Refresh</button></div>
      {overview && <>
        <section className="stats"><article><span>Neo4K connection</span><strong>{overview.panel.connected ? "Connected" : "Unavailable"}</strong><small>Live panel status</small></article><article><span>Reseller credits</span><strong>{overview.panel.credits ?? "—"}</strong><small>Balance reported by Neo4K; not a subscription count</small></article><article><span>Active +Nova subscriptions</span><strong>{overview.totals.activeSubscriptions}</strong><small>{overview.totals.completedPanelLines} lines created through this integration</small></article></section>
        <section className="admin-grid"><div className="panel-card"><h2>Neo4K bouquets</h2><p>Neo4K lists content packages and reseller credits. It does not report a stock count of unsold subscriptions; a line is created after a verified payment. The credit cost per line is not provided by this API.</p>{overview.panel.bouquets.length ? <ul>{overview.panel.bouquets.map((item) => <li key={item.id}><strong>{item.name}</strong><code>#{item.id}</code></li>)}</ul> : <p>No bouquets returned.</p>}</div><div className="panel-card"><h2>+Nova plans for sale</h2><p>These are the configured website offers. Prices are temporary demo values.</p>{overview.plans.length ? <ul>{overview.plans.map((plan) => <li key={plan.code}><strong>{plan.name_en}</strong><span>{plan.duration_months ? `${plan.duration_months} month(s)` : `${plan.duration_days} days`} · {plan.amount_minor && plan.currency ? `${(Number(plan.amount_minor) / 100).toFixed(2)} ${plan.currency}` : "No price"} · {plan.is_active ? "active" : "inactive"}</span></li>)}</ul> : <p>No plans configured.</p>}</div></section>
        <section className="panel-card"><h2>Configure a monthly plan</h2><p>Enter approved selling terms. Saving a plan does not create a Neo4K line or charge a customer.</p><form className="plan-form" onSubmit={(event) => void savePlan(event)}>
          <label>Plan code<input required pattern="[a-z0-9][a-z0-9_-]{2,63}" value={planDraft.code} onChange={(event) => setPlanDraft({ ...planDraft, code: event.target.value })} placeholder="nova_monthly" /></label>
          <label>English name<input required value={planDraft.nameEn} onChange={(event) => setPlanDraft({ ...planDraft, nameEn: event.target.value })} /></label>
          <label>Arabic name<input required value={planDraft.nameAr} onChange={(event) => setPlanDraft({ ...planDraft, nameAr: event.target.value })} /></label>
          <label>Duration<select value={planDraft.months} onChange={(event) => setPlanDraft({ ...planDraft, months: Number(event.target.value) })}><option value={1}>1 month</option><option value={3}>3 months</option><option value={6}>6 months</option><option value={12}>12 months</option></select></label>
          <label>Neo4K bouquet<select required value={planDraft.bouquetId} onChange={(event) => setPlanDraft({ ...planDraft, bouquetId: event.target.value })}><option value="">Choose package</option>{overview.panel.bouquets.map((item) => <option value={item.id} key={item.id}>{item.name} (#{item.id})</option>)}</select></label>
          <label>Price<input required type="number" min="0.01" step="0.01" value={planDraft.amount} onChange={(event) => setPlanDraft({ ...planDraft, amount: event.target.value })} /></label>
          <label>Currency<input required pattern="[A-Za-z]{3}" maxLength={3} value={planDraft.currency} onChange={(event) => setPlanDraft({ ...planDraft, currency: event.target.value })} placeholder="MAD" /></label>
          <button disabled={!overview.panel.connected} type="submit">Save plan</button>
        </form>{planMessage && <p role="status">{planMessage}</p>}</section>
        <section className="panel-card"><h2>Recent orders</h2><div className="table-wrap"><table><thead><tr><th>Customer</th><th>Plan</th><th>Amount</th><th>Status</th><th>Created</th></tr></thead><tbody>{overview.orders.map((order) => <tr key={order.id}><td>{order.customer_email}</td><td>{order.plan_name}</td><td>{(order.amount_minor / 100).toFixed(2)} {order.currency}</td><td><span className="status">{order.status}</span></td><td>{new Date(order.created_at).toLocaleDateString()}</td></tr>)}</tbody></table>{!overview.orders.length && <p>No orders yet.</p>}</div></section>
        <section className="panel-card"><h2>Recent subscriptions</h2><div className="table-wrap"><table><thead><tr><th>Account ID</th><th>Plan</th><th>Status</th><th>Ends</th></tr></thead><tbody>{overview.subscriptions.map((subscription) => <tr key={subscription.id}><td><code>{subscription.user_id}</code></td><td>{subscription.plan_name}</td><td><span className="status">{subscription.status}</span></td><td>{new Date(subscription.ends_at).toLocaleDateString()}</td></tr>)}</tbody></table>{!overview.subscriptions.length && <p>No subscriptions yet.</p>}</div></section>
        <section className="panel-card"><h2>Panel provisioning</h2><p>An uncertain result needs manual reconciliation in Neo4K before any new create request.</p><div className="table-wrap"><table><thead><tr><th>Order ID</th><th>Status</th><th>Started</th></tr></thead><tbody>{overview.provisioning.map((attempt) => <tr key={attempt.order_id}><td><code>{attempt.order_id}</code></td><td><span className="status">{attempt.status}</span></td><td>{new Date(attempt.created_at).toLocaleString()}</td></tr>)}</tbody></table>{!overview.provisioning.length && <p>No panel provisioning attempts yet.</p>}</div></section>
      </>}
    </>}
    {loading && <p className="notice">Loading…</p>}{error && <p className="notice error" role="alert">{error}</p>}
  </main>;
}
