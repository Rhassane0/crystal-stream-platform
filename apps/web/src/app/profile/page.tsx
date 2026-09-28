"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  SiteFooter,
  SiteHeader,
  useSiteLanguage,
} from "@/components/site-chrome";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

function SolarIcon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <span
      className="solar-icon"
      aria-hidden
      style={{
        width: size,
        height: size,
        WebkitMaskImage: `url("https://api.iconify.design/solar/${name}.svg")`,
        maskImage: `url("https://api.iconify.design/solar/${name}.svg")`,
      }}
    />
  );
}

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002";

type Dashboard = {
  profile: {
    display_name: string | null;
    locale: "ar" | "en";
    email: string | null;
  };
  subscriptions: Array<{
    id: string;
    status: string;
    starts_at: string;
    ends_at: string;
    plan_name_ar: string;
    plan_name_en: string;
    max_devices: number;
    device_switch_count: number;
    last_device_switch_at: string | null;
    devices?: Array<{
      id: string;
      name: string;
      platform: string;
      activated_at: string;
    }>;
  }>;
  orders: Array<{
    id: string;
    status: string;
    currency: string;
    amount_minor: number;
    paid_at: string | null;
    fulfilled_at: string | null;
    created_at: string;
    plan_name_ar: string;
    plan_name_en: string;
  }>;
};

type PanelOffer = {
  code: string;
  name: string;
  amountMinor: number;
  currency: string;
  months: number;
};

function formatDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
    new Date(value),
  );
}

function isSubscriptionActive(
  subscription: Dashboard["subscriptions"][number],
) {
  return (
    subscription.status === "active" &&
    new Date(subscription.ends_at).getTime() > Date.now()
  );
}

export default function DashboardPage() {
  const { language, setLanguage, direction } = useSiteLanguage();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [sessionStatus, setSessionStatus] = useState<
    "loading" | "signedOut" | "signedIn"
  >("loading");
  const [message, setMessage] = useState("Loading your account…");
  const [isStartingCheckout, setIsStartingCheckout] = useState(false);
  const [panelOffers, setPanelOffers] = useState<PanelOffer[]>([]);
  const [switchingDeviceId, setSwitchingDeviceId] = useState<string | null>(
    null,
  );
  const isArabic = language === "ar";
  const locale = isArabic ? "ar-MA" : "en";
  const nameFor = (ar: string, en: string) => (isArabic ? ar : en);

  useEffect(() => {
    let cancelled = false;
    void fetch(`${apiBaseUrl}/v1/payments/panel-offers`)
      .then(async (response) => response.ok ? (await response.json()) as PanelOffer[] : [])
      .then((offers) => { if (!cancelled) setPanelOffers(offers); })
      .catch(() => { if (!cancelled) setPanelOffers([]); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data } = await supabase.auth.getSession();
        if (!data.session) {
          setSessionStatus("signedOut");
          if (!cancelled)
            setMessage(
              isArabic
                ? "سجّل الدخول لعرض حسابك."
                : "Sign in to view your account.",
            );
          return;
        }
        setSessionStatus("signedIn");
        let paymentConfirmed = false;
        const parameters = new URLSearchParams(window.location.search);
        const checkoutSessionId = parameters.get("session_id");
        if (parameters.get("payment") === "success" && checkoutSessionId) {
          const confirmation = await fetch(
            `${apiBaseUrl}/v1/payments/test-checkout/confirm`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${data.session.access_token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ sessionId: checkoutSessionId }),
            },
          );
          if (!confirmation.ok) {
            const body = (await confirmation.json().catch(() => null)) as {
              message?: string;
            } | null;
            throw new Error(
              body?.message ??
                (isArabic
                  ? "تم الدفع، لكن تعذّر تفعيل الاشتراك."
                  : "Payment succeeded, but subscription activation failed."),
            );
          }
          paymentConfirmed = true;
          window.sessionStorage.removeItem("crystal:checkout:idempotency:v1");
          window.history.replaceState({}, "", "/profile");
        }
        let response = await fetch(`${apiBaseUrl}/v1/me/dashboard`, {
          headers: { Authorization: `Bearer ${data.session.access_token}` },
        });
        if (response.status === 401) {
          const { data: refreshed, error: refreshError } =
            await supabase.auth.refreshSession();
          if (refreshError || !refreshed.session) {
            await supabase.auth.signOut();
            throw new Error(
              isArabic
                ? "انتهت جلسة الدخول. سجّل الدخول مرة أخرى."
                : "Your session expired. Please sign in again.",
            );
          }
          response = await fetch(`${apiBaseUrl}/v1/me/dashboard`, {
            headers: {
              Authorization: `Bearer ${refreshed.session.access_token}`,
            },
          });
        }
        if (response.status === 401) {
          await supabase.auth.signOut({ scope: "local" });
          throw new Error(
            isArabic
              ? "انتهت جلسة الدخول. سجّل الدخول مرة أخرى."
              : "Your session expired. Please sign in again.",
          );
        }
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as {
            message?: string;
          } | null;
          throw new Error(
            body?.message ??
              (isArabic
                ? "تعذّر تحميل بيانات الحساب."
                : "Unable to load account data"),
          );
        }
        const result = (await response.json()) as Dashboard;
        if (!cancelled) {
          setDashboard(result);
          setMessage(
            paymentConfirmed
              ? isArabic
                ? "تم تأكيد الدفع التجريبي وتفعيل الاشتراك."
                : "Test payment confirmed and subscription activated."
              : "",
          );
        }
      } catch (error) {
        if (!cancelled)
          setMessage(
            error instanceof Error
              ? error.message
              : "Unable to load account data",
          );
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [isArabic]);

  async function signOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    setDashboard(null);
    setSessionStatus("signedOut");
    setMessage(isArabic ? "تم تسجيل الخروج." : "You have been signed out.");
  }

  async function requestPasswordReset() {
    const email = dashboard?.profile.email;
    if (!email) return;
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setMessage(
      error
        ? error.message
        : isArabic
          ? "تم إرسال رابط إعادة تعيين كلمة المرور."
          : "Password reset link sent.",
    );
  }

  async function startTestCheckout() {
    if (isStartingCheckout) return;
    setIsStartingCheckout(true);
    setMessage(
      isArabic
        ? "جارٍ إنشاء الدفع التجريبي…"
        : "Creating your Stripe test checkout…",
    );
    try {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      if (!data.session)
        throw new Error(isArabic ? "سجّل الدخول أولاً." : "Sign in first.");
      const storageKey = "crystal:checkout:idempotency:v1";
      const idempotencyKey =
        window.sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
      window.sessionStorage.setItem(storageKey, idempotencyKey);
      const response = await fetch(`${apiBaseUrl}/v1/payments/test-checkout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${data.session.access_token}`,
          "Idempotency-Key": idempotencyKey,
        },
      });
      const result = (await response.json()) as {
        checkoutUrl?: string;
        message?: string;
      };
      if (!response.ok || !result.checkoutUrl)
        throw new Error(result.message ?? "Unable to create checkout");
      window.location.assign(result.checkoutUrl);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to create checkout",
      );
      setIsStartingCheckout(false);
    }
  }

  async function startPanelCheckout(planCode: string) {
    if (isStartingCheckout) return;
    setIsStartingCheckout(true);
    setMessage(isArabic ? "جارٍ إنشاء صفحة الدفع التجريبي…" : "Creating test checkout…");
    try {
      const { data } = await createSupabaseBrowserClient().auth.getSession();
      if (!data.session) throw new Error(isArabic ? "سجّل الدخول أولاً." : "Sign in first.");
      const storageKey = `nova:panel-checkout:${planCode}`;
      const key = window.sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
      window.sessionStorage.setItem(storageKey, key);
      const response = await fetch(`${apiBaseUrl}/v1/payments/panel-checkout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session.access_token}`, "Idempotency-Key": key, "Content-Type": "application/json" },
        body: JSON.stringify({ planCode }),
      });
      const result = (await response.json()) as { checkoutUrl?: string; message?: string };
      if (!response.ok || !result.checkoutUrl) throw new Error(result.message ?? "Unable to create checkout");
      window.location.assign(result.checkoutUrl);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Unable to create checkout");
      setIsStartingCheckout(false);
    }
  }

  async function switchDevice(subscriptionId: string, deviceId: string) {
    if (switchingDeviceId) return;
    setSwitchingDeviceId(deviceId);
    setMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      if (!data.session)
        throw new Error(isArabic ? "سجّل الدخول أولاً." : "Sign in first.");
      const response = await fetch(
        `${apiBaseUrl}/v1/me/subscriptions/${subscriptionId}/devices/${deviceId}/switch`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${data.session.access_token}` },
        },
      );
      const result = (await response.json().catch(() => null)) as {
        switchCount?: number;
        switchesRemaining?: number;
        message?: string;
      } | null;
      if (!response.ok) throw new Error(result?.message ?? "Unable to switch device");
      setDashboard((current) =>
        current
          ? {
              ...current,
              subscriptions: current.subscriptions.map((subscription) =>
                subscription.id === subscriptionId
                  ? {
                      ...subscription,
                      devices: (subscription.devices ?? []).filter(
                        (device) => device.id !== deviceId,
                      ),
                      device_switch_count:
                        result?.switchCount ?? subscription.device_switch_count,
                      last_device_switch_at: new Date().toISOString(),
                    }
                  : subscription,
              ),
            }
          : current,
      );
      setMessage(
        isArabic
          ? `تم تحرير الجهاز. بقيت ${result?.switchesRemaining ?? 0} عمليات تبديل.`
          : `Device released. ${result?.switchesRemaining ?? 0} switches remain.`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to switch device",
      );
    } finally {
      setSwitchingDeviceId(null);
    }
  }

  const profileName =
    dashboard?.profile.display_name ||
    (isArabic ? "حساب +Nova" : "+Nova account");
  const profileInitial = (
    dashboard?.profile.display_name ||
    dashboard?.profile.email ||
    "C"
  )
    .trim()
    .charAt(0)
    .toUpperCase();
  const activeSubscriptions =
    dashboard?.subscriptions.filter(isSubscriptionActive) ?? [];
  const activeDeviceCount = activeSubscriptions.reduce(
    (total, item) => total + (item.devices?.length ?? 0),
    0,
  );
  const statusLabel = (status: string) =>
    status === "expired" ? (isArabic ? "منتهي" : "Expired") : status;

  return (
    <main className="site-shell profile-page" dir={direction}>
      <SiteHeader language={language} setLanguage={setLanguage} />

      <section className="member-account" id="account">
        {sessionStatus !== "signedIn" || !dashboard ? (
          <div className="dashboard-empty member-account-state">
            <p>{message}</p>
            {sessionStatus === "signedOut" && (
              <Link className="gold-button" href="/manage-playlist">
                {isArabic ? "تسجيل الدخول" : "Sign in"}
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="account-heading">
              <div>
                <span>{isArabic ? "حسابي" : "My account"}</span>
                <h2>{isArabic ? "ملفك الشخصي" : "Your profile"}</h2>
              </div>
              <small>
                {isArabic
                  ? "كل تفاصيل حسابك في مكان واحد"
                  : "Everything about your account in one place"}
              </small>
            </div>

            <article className="profile-card">
              <div className="profile-avatar">{profileInitial}</div>
              <div className="profile-identity">
                <span>
                  {isArabic ? "عضو +Nova" : "+Nova member"}
                </span>
                <h1>{profileName}</h1>
                <p>{dashboard.profile.email}</p>
              </div>
              <div className="profile-stats">
                <div>
                  <strong>{activeSubscriptions.length}</strong>
                  <span>
                    {isArabic ? "اشتراك نشط" : "Active subscriptions"}
                  </span>
                </div>
                <div>
                  <strong>{activeDeviceCount}</strong>
                  <span>{isArabic ? "جهاز مفعّل" : "Active devices"}</span>
                </div>
              </div>
              <div className="dashboard-actions">
                <button
                  className="outline-button"
                  onClick={requestPasswordReset}
                >
                  {isArabic ? "تغيير كلمة المرور" : "Reset password"}
                </button>
                <button className="outline-button" onClick={signOut}>
                  {isArabic ? "تسجيل الخروج" : "Sign out"}
                </button>
              </div>
            </article>

            {message && <p className="form-success">{message}</p>}

            <section className="dashboard-section subscription-overview">
              <div className="account-heading">
                <div>
                  <span>02</span>
                  <h2>{isArabic ? "اشتراكاتك" : "Your subscriptions"}</h2>
                </div>
              </div>
              <div className="dashboard-grid">
                {dashboard.subscriptions.length === 0 ? (
                  <article className="dashboard-card empty-subscription">
                    <span className="status">
                      {isArabic ? "لا يوجد اشتراك" : "No subscription"}
                    </span>
                    <h3>
                      {isArabic ? "ابدأ باختيار باقتك" : "Choose your package"}
                    </h3>
                    <p>
                      {isArabic
                        ? "لا توجد اشتراكات نشطة في حسابك حالياً."
                        : "There are no active subscriptions on your account."}
                    </p>
                    <button
                      className="gold-button"
                      onClick={startTestCheckout}
                      disabled={isStartingCheckout}
                    >
                      {isArabic
                        ? "دفع Stripe تجريبي — دون رسوم"
                        : "Stripe sandbox payment — no charge"}
                    </button>
                  </article>
                ) : (
                  dashboard.subscriptions.map((subscription) => {
                    const devices = subscription.devices ?? [];
                    const effectiveStatus = isSubscriptionActive(subscription)
                      ? "active"
                      : subscription.status === "active"
                        ? "expired"
                        : subscription.status;
                    return (
                      <article
                        className="dashboard-card subscription-ticket"
                        key={subscription.id}
                      >
                        <span className={`status status-${effectiveStatus}`}>
                          {statusLabel(effectiveStatus)}
                        </span>
                        <h3>
                          {nameFor(
                            subscription.plan_name_ar,
                            subscription.plan_name_en,
                          )}
                        </h3>
                        <div className="subscription-dates">
                          <p>
                            <small>{isArabic ? "بدأ" : "Started"}</small>
                            {formatDate(subscription.starts_at, locale)}
                          </p>
                          <p>
                            <small>
                              {effectiveStatus === "expired"
                                ? isArabic
                                  ? "انتهى"
                                  : "Ended"
                                : isArabic
                                  ? "ينتهي"
                                  : "Ends"}
                            </small>
                            {formatDate(subscription.ends_at, locale)}
                          </p>
                        </div>
                        <p>
                          {isArabic ? "الأجهزة المفعّلة" : "Active devices"}:{" "}
                          {devices.length} / {subscription.max_devices}
                        </p>
                        <p className="device-switch-allowance">
                          {isArabic ? "عمليات تبديل الجهاز المتبقية" : "Device switches remaining"}:{" "}
                          {Math.max(0, 5 - subscription.device_switch_count)} / 5
                        </p>
                        {devices.length > 0 && (
                          <ul className="dashboard-device-list">
                            {devices.map((device) => (
                              <li key={device.id}>
                                <div>
                                  <strong>{device.name}</strong>
                                  <span>
                                    {device.platform.replaceAll("_", " ")}
                                  </span>
                                </div>
                                <button
                                  className="device-switch-button"
                                  disabled={
                                    switchingDeviceId === device.id ||
                                    subscription.device_switch_count >= 5
                                  }
                                  onClick={() =>
                                    void switchDevice(subscription.id, device.id)
                                  }
                                >
                                  {switchingDeviceId === device.id
                                    ? isArabic
                                      ? "جارٍ التبديل…"
                                      : "Switching…"
                                    : isArabic
                                      ? "تبديل الجهاز"
                                      : "Switch device"}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </article>
                    );
                  })
                )}
                {dashboard.subscriptions.length > 0 &&
                  activeSubscriptions.length === 0 && (
                    <article className="dashboard-card empty-subscription">
                      <span className="status status-expired">
                        {isArabic
                          ? "لا يوجد اشتراك نشط"
                          : "No active subscription"}
                      </span>
                      <h3>
                        {isArabic ? "ابدأ اختباراً جديداً" : "Start a new test"}
                      </h3>
                      <p>
                        {isArabic
                          ? "انتهت اشتراكاتك السابقة. يمكنك الآن تجربة مسار Stripe من جديد."
                          : "Your previous subscriptions have ended. You can now test the Stripe flow again."}
                      </p>
                      <button
                        className="gold-button"
                        onClick={startTestCheckout}
                        disabled={isStartingCheckout}
                      >
                        {isArabic
                          ? "دفع Stripe تجريبي — دون رسوم"
                          : "Stripe sandbox payment — no charge"}
                      </button>
                    </article>
                  )}
              </div>
              {activeSubscriptions.length === 0 && panelOffers.length > 0 && (
                <div className="dashboard-grid">
                  {panelOffers.map((offer) => (
                    <article className="dashboard-card empty-subscription" key={offer.code}>
                      <span className="status">{isArabic ? "باقة متاحة" : "Available plan"}</span>
                      <h3>{offer.name}</h3>
                      <p>{offer.months} {isArabic ? "شهر" : offer.months === 1 ? "month" : "months"} · {new Intl.NumberFormat(locale, { style: "currency", currency: offer.currency }).format(offer.amountMinor / 100)}</p>
                      <button className="gold-button" onClick={() => void startPanelCheckout(offer.code)} disabled={isStartingCheckout}>
                        {isArabic ? "المتابعة إلى الدفع التجريبي" : "Continue to test checkout"}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="activation-feature">
              <div className="activation-icon">
                <SolarIcon name="key-square-2-bold" size={31} />
              </div>
              <div>
                <small>{isArabic ? "ميزة الحساب" : "Account feature"}</small>
                <h2>
                  {isArabic ? "تسجيل جهاز جديد" : "Register a new device"}
                </h2>
                <p>
                  {isArabic
                    ? "بعد التأكد من اشتراكك، سجّل الدخول بالحساب نفسه في تطبيق +Nova على الهاتف أو التلفاز."
                    : "After checking your subscription, sign in with the same account in the +Nova phone or TV app."}
                </p>
              </div>
              <Link className="gold-button large" href="/manage-playlist">
                {isArabic ? "إدارة الأجهزة" : "Manage devices"}
              </Link>
            </section>

            <section className="dashboard-section order-history">
              <div className="account-heading">
                <div>
                  <span>04</span>
                  <h2>{isArabic ? "سجل الطلبات" : "Order history"}</h2>
                </div>
              </div>
              {dashboard.orders.length === 0 ? (
                <p className="orders-empty">
                  {isArabic ? "لا توجد طلبات حتى الآن." : "No orders yet."}
                </p>
              ) : (
                <div className="dashboard-table">
                  <div className="dashboard-row dashboard-heading">
                    <span>{isArabic ? "الخطة" : "Plan"}</span>
                    <span>{isArabic ? "الحالة" : "Status"}</span>
                    <span>{isArabic ? "المبلغ" : "Amount"}</span>
                    <span>{isArabic ? "التاريخ" : "Date"}</span>
                  </div>
                  {dashboard.orders.map((order) => (
                    <div className="dashboard-row" key={order.id}>
                      <span>
                        {nameFor(order.plan_name_ar, order.plan_name_en)}
                      </span>
                      <span>{order.status}</span>
                      <span>
                        {new Intl.NumberFormat(locale, {
                          style: "currency",
                          currency: order.currency,
                        }).format(order.amount_minor / 100)}
                      </span>
                      <span>{formatDate(order.created_at, locale)}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </section>
      <SiteFooter language={language} />
    </main>
  );
}
