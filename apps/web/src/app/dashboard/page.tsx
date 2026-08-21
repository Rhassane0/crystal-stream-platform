"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  PageIntro,
  SiteFooter,
  SiteHeader,
  useSiteLanguage,
} from "@/components/site-chrome";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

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

function formatDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
    new Date(value),
  );
}

export default function DashboardPage() {
  const { language, setLanguage, direction } = useSiteLanguage();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [message, setMessage] = useState("Loading your account…");
  const isArabic = language === "ar";
  const locale = isArabic ? "ar-MA" : "en";
  const nameFor = (ar: string, en: string) => (isArabic ? ar : en);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data } = await supabase.auth.getSession();
        if (!data.session) {
          if (!cancelled)
            setMessage(
              isArabic
                ? "سجّل الدخول لعرض حسابك."
                : "Sign in to view your account.",
            );
          return;
        }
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
          window.history.replaceState({}, "", "/dashboard");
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
      const response = await fetch(`${apiBaseUrl}/v1/payments/test-checkout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session.access_token}` },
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
    }
  }

  return (
    <main className="site-shell" dir={direction}>
      <SiteHeader language={language} setLanguage={setLanguage} />
      <PageIntro
        eyebrow={isArabic ? "حسابي" : "My account"}
        title={
          dashboard?.profile.display_name ??
          (isArabic ? "لوحة العميل" : "Customer dashboard")
        }
        description={
          dashboard?.profile.email ??
          (isArabic
            ? "تابع اشتراكاتك وأجهزتك وطلباتك."
            : "Track subscriptions, devices, and order history.")
        }
      />
      <section className="page-content dashboard-content">
        {dashboard && dashboard.subscriptions.length === 0 && (
          <button className="gold-button" onClick={startTestCheckout}>
            {isArabic
              ? "دفع تجريبي عبر Stripe — بدون رسوم حقيقية"
              : "Stripe sandbox payment — no real charge"}
          </button>
        )}
        {!dashboard ? (
          <div className="dashboard-empty">
            <p>{message}</p>
            <Link className="gold-button" href="/manage-playlist">
              {isArabic ? "تسجيل الدخول" : "Sign in"}
            </Link>
          </div>
        ) : (
          <>
            <div className="dashboard-actions">
              <Link className="outline-button" href="/manage-playlist">
                {isArabic ? "تفعيل جهاز" : "Activate a device"}
              </Link>
              <button className="outline-button" onClick={requestPasswordReset}>
                {isArabic ? "إعادة تعيين كلمة المرور" : "Reset password"}
              </button>
              <button className="outline-button" onClick={signOut}>
                {isArabic ? "تسجيل الخروج" : "Sign out"}
              </button>
            </div>
            {message && <p className="form-success">{message}</p>}
            <section className="dashboard-section">
              <h2>{isArabic ? "الاشتراكات" : "Subscriptions"}</h2>
              <div className="dashboard-grid">
                {dashboard.subscriptions.length === 0 ? (
                  <p>
                    {isArabic
                      ? "لا توجد اشتراكات بعد."
                      : "No subscriptions yet."}
                  </p>
                ) : (
                  dashboard.subscriptions.map((subscription) => {
                    const devices = subscription.devices ?? [];
                    return (
                      <article className="dashboard-card" key={subscription.id}>
                        <span
                          className={`status status-${subscription.status}`}
                        >
                          {subscription.status}
                        </span>
                        <h3>
                          {nameFor(
                            subscription.plan_name_ar,
                            subscription.plan_name_en,
                          )}
                        </h3>
                        <p>
                          {isArabic ? "ينتهي في" : "Ends"}:{" "}
                          {formatDate(subscription.ends_at, locale)}
                        </p>
                        <p>
                          {isArabic ? "الأجهزة المفعّلة" : "Active devices"}:{" "}
                          {devices.length} / {subscription.max_devices}
                        </p>
                        {devices.length === 0 ? (
                          <p>
                            {isArabic
                              ? "لا يوجد جهاز مفعّل"
                              : "No active device"}
                          </p>
                        ) : (
                          <ul className="dashboard-device-list">
                            {devices.map((device) => (
                              <li key={device.id}>
                                <strong>{device.name}</strong>
                                <span>
                                  {device.platform.replaceAll("_", " ")}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            </section>
            <section className="dashboard-section">
              <h2>{isArabic ? "سجل الطلبات" : "Order history"}</h2>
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
            </section>
          </>
        )}
      </section>
      <SiteFooter language={language} />
    </main>
  );
}
