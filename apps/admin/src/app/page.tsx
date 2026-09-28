"use client";

import "./admin.css";

import { createBrowserClient } from "@supabase/ssr";
import { useCallback, useEffect, useMemo, useState } from "react";

type Language = "ar" | "en";
type Plan = {
  code: string;
  name_ar: string;
  name_en: string;
  duration_months: number;
  amount_minor: string;
  currency: string;
  bouquet_id: string;
};
type Overview = {
  panel: {
    connected: boolean;
    credits: number | null;
    bouquets: { id: string; name: string }[];
  };
  plans: Plan[];
  totals: { activeSubscriptions: number; completedPanelLines: number };
  orders: {
    id: string;
    status: string;
    customer_email: string;
    currency: string;
    amount_minor: number;
    created_at: string;
    plan_name: string;
    plan_name_ar: string;
  }[];
  subscriptions: {
    id: string;
    status: string;
    user_id: string;
    ends_at: string;
    plan_name: string;
    plan_name_ar: string;
  }[];
  provisioning: { order_id: string; status: string; created_at: string }[];
};

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002";
const initialDraft = {
  code: "",
  nameEn: "",
  nameAr: "",
  months: 1,
  bouquetId: "",
  amount: "",
  currency: "SAR",
};
const messages = {
  ar: {
    console: "لوحة الإدارة",
    workspace: "مساحة عمل المشرف",
    privateAccess: "وصول خاص",
    signInTitle: "تسجيل الدخول إلى إدارة +Nova",
    signInDescription:
      "استخدم حساب +Nova المخوّل لمتابعة المبيعات والاشتراكات والربط مع Neo4K.",
    email: "البريد الإلكتروني",
    password: "كلمة المرور",
    signIn: "تسجيل الدخول",
    signOut: "تسجيل الخروج",
    refresh: "تحديث البيانات",
    overview: "نظرة عامة",
    title: "المبيعات والاشتراكات في مكان واحد",
    subtitle:
      "تابع عروض +Nova والاشتراكات الصادرة ورصيد الموزّع. يتم إنشاء الاشتراك في Neo4K بعد تأكيد الدفع.",
    connected: "Neo4K متصل",
    unavailable: "Neo4K غير متاح",
    liveStatus: "حالة الاتصال المباشر",
    credits: "رصيد الموزّع",
    creditsHint: "رصيد Neo4K، وليس عدد الاشتراكات",
    activeSubscriptions: "الاشتراكات النشطة",
    activeHint: "حسابات +Nova المفعّلة الآن",
    issuedLines: "الاشتراكات الصادرة",
    issuedHint: "تم إنشاؤها عبر هذا الربط",
    offers: "العروض المعروضة",
    offersHint: "خطط شهرية مرتبطة بـ Neo4K",
    capacityTitle: "كم اشتراكاً يمكن بيعُه؟",
    capacityText:
      "لا يوفّر الـ API عدد اشتراكات جاهزة للبيع أو تكلفة كل مدة من رصيد الموزّع. تُنشأ الاشتراكات عند الدفع، لذلك لا يمكن تحويل الرصيد إلى عدد دقيق بدون جدول تكلفة رسمي من Neo4K.",
    catalog: "باقات Neo4K",
    catalogHint: "الباقة تحدد المحتوى، وليست اشتراكاً جاهزاً.",
    noBouquets: "لم تصل باقات من Neo4K.",
    salesPlans: "خطط +Nova المعروضة للبيع",
    demoPrices:
      "الأسعار المعروضة تجريبية حتى اعتماد الأسعار النهائية. لا تظهر خطط اختبار اليوم الواحد هنا.",
    noPlans: "لا توجد خطط شهرية مفعّلة.",
    month: "شهر",
    months: "أشهر",
    package: "الباقة",
    recentOrders: "آخر الطلبات",
    recentSubscriptions: "آخر الاشتراكات",
    historyHint:
      "يتضمن السجل اختبارات اليوم الواحد السابقة، لكنها ليست معروضة للبيع.",
    provisioning: "إنشاء الاشتراكات في Neo4K",
    provisioningHint:
      "الحالات غير المؤكدة تتطلب مراجعة في Neo4K قبل إعادة المحاولة.",
    customer: "العميل",
    plan: "الخطة",
    amount: "المبلغ",
    status: "الحالة",
    created: "التاريخ",
    account: "الحساب",
    ends: "ينتهي",
    order: "الطلب",
    started: "بدأ في",
    noOrders: "لم تُسجل طلبات بعد.",
    noSubscriptions: "لا توجد اشتراكات بعد.",
    noProvisioning: "لم تُنشأ اشتراكات من هذه اللوحة بعد.",
    configure: "إدارة خطة شهرية",
    configureHint:
      "تعديل السعر أو ربط الباقة لا ينشئ اشتراكاً ولا يخصم رصيداً.",
    code: "رمز الخطة",
    nameEn: "الاسم بالإنجليزية",
    nameAr: "الاسم بالعربية",
    duration: "المدة",
    choosePackage: "اختر باقة",
    price: "السعر",
    currency: "العملة",
    save: "حفظ الخطة",
    saved: "تم حفظ الخطة.",
    saveFailed: "تعذر حفظ الخطة. تحقق من البيانات والباقة.",
    signInAgain: "سجّل الدخول مجدداً قبل الحفظ.",
    authMissing: "إعدادات تسجيل الدخول غير متوفرة.",
    unauthorized: "هذا الحساب غير مخوّل لإدارة +Nova.",
    loadFailed: "تعذر تحميل لوحة الإدارة.",
    loading: "جارٍ تحميل البيانات…",
    active: "نشط",
    paid: "مدفوع",
    fulfilled: "مكتمل",
    pending: "معلّق",
    awaiting_payment: "بانتظار الدفع",
    completed: "مكتمل",
    uncertain: "غير مؤكد",
    requested: "قيد الإنشاء",
    cancelled: "ملغى",
    expired: "منتهي",
  },
  en: {
    console: "Admin console",
    workspace: "Admin workspace",
    privateAccess: "Private access",
    signInTitle: "Sign in to +Nova admin",
    signInDescription:
      "Use your authorized +Nova account to monitor sales, subscriptions, and Neo4K.",
    email: "Email",
    password: "Password",
    signIn: "Sign in",
    signOut: "Sign out",
    refresh: "Refresh data",
    overview: "Overview",
    title: "Sales and subscriptions at a glance",
    subtitle:
      "Monitor +Nova offers, issued subscriptions, and reseller credits. Neo4K creates a line after verified payment.",
    connected: "Neo4K connected",
    unavailable: "Neo4K unavailable",
    liveStatus: "Live connection status",
    credits: "Reseller credits",
    creditsHint: "Neo4K balance, not subscription stock",
    activeSubscriptions: "Active subscriptions",
    activeHint: "+Nova accounts active now",
    issuedLines: "Issued subscriptions",
    issuedHint: "Created through this integration",
    offers: "Offers for sale",
    offersHint: "Monthly plans mapped to Neo4K",
    capacityTitle: "How many subscriptions can be sold?",
    capacityText:
      "The API does not report ready-to-sell stock or the credit cost per duration. Lines are created after payment, so a reliable quantity needs Neo4K's official credit-cost table.",
    catalog: "Neo4K bouquets",
    catalogHint: "A bouquet defines content, not a pre-created subscription.",
    noBouquets: "Neo4K returned no bouquets.",
    salesPlans: "+Nova plans for sale",
    demoPrices:
      "Prices are temporary demo values. One-day test plans are excluded.",
    noPlans: "No active monthly plans.",
    month: "month",
    months: "months",
    package: "Bouquet",
    recentOrders: "Recent orders",
    recentSubscriptions: "Recent subscriptions",
    historyHint:
      "History includes earlier one-day tests; they are not for sale.",
    provisioning: "Neo4K provisioning",
    provisioningHint:
      "Uncertain results need checking in Neo4K before another attempt.",
    customer: "Customer",
    plan: "Plan",
    amount: "Amount",
    status: "Status",
    created: "Created",
    account: "Account",
    ends: "Ends",
    order: "Order",
    started: "Started",
    noOrders: "No orders yet.",
    noSubscriptions: "No subscriptions yet.",
    noProvisioning: "No lines have been created here yet.",
    configure: "Manage a monthly plan",
    configureHint:
      "Changing a price or bouquet does not create a line or spend credits.",
    code: "Plan code",
    nameEn: "English name",
    nameAr: "Arabic name",
    duration: "Duration",
    choosePackage: "Choose bouquet",
    price: "Price",
    currency: "Currency",
    save: "Save plan",
    saved: "Plan saved.",
    saveFailed: "Plan could not be saved. Check the details and bouquet.",
    signInAgain: "Sign in again before saving.",
    authMissing: "Authentication is not configured.",
    unauthorized: "This account is not authorized for +Nova admin.",
    loadFailed: "Unable to load the admin overview.",
    loading: "Loading data…",
    active: "Active",
    paid: "Paid",
    fulfilled: "Fulfilled",
    pending: "Pending",
    awaiting_payment: "Awaiting payment",
    completed: "Completed",
    uncertain: "Uncertain",
    requested: "Creating",
    cancelled: "Cancelled",
    expired: "Expired",
  },
} as const;

function formatDate(value: string, language: Language) {
  return new Intl.DateTimeFormat(language === "ar" ? "ar-MA" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export default function AdminPage() {
  const [language, setLanguage] = useState<Language>("ar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [planMessage, setPlanMessage] = useState("");
  const [planDraft, setPlanDraft] = useState(initialDraft);
  const copy = messages[language];
  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    return url && key ? createBrowserClient(url, key) : null;
  }, []);

  function changeLanguage(next: Language) {
    setLanguage(next);
  }

  const refresh = useCallback(async () => {
    if (!supabase) {
      setError("authMissing");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const { data } = await supabase.auth.getSession();
      setSignedIn(Boolean(data.session));
      if (!data.session) {
        setOverview(null);
        return;
      }
      const response = await fetch(apiUrl + "/v1/admin/overview", {
        headers: { Authorization: "Bearer " + data.session.access_token },
        cache: "no-store",
      });
      if (!response.ok) {
        setOverview(null);
        throw new Error(
          response.status === 403 ? "unauthorized" : "loadFailed",
        );
      }
      setOverview((await response.json()) as Overview);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "loadFailed");
    } finally {
      setLoading(false);
    }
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
    const result = await supabase.auth.signInWithPassword({ email, password });
    setPassword("");
    if (result.error) {
      setError(result.error.message);
      setLoading(false);
      return;
    }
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
    if (!data.session) {
      setPlanMessage(copy.signInAgain);
      return;
    }
    const response = await fetch(apiUrl + "/v1/admin/plans", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + data.session.access_token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        code: planDraft.code,
        nameEn: planDraft.nameEn,
        nameAr: planDraft.nameAr,
        months: planDraft.months,
        bouquetId: planDraft.bouquetId,
        amountMinor: Math.round(Number(planDraft.amount) * 100),
        currency: planDraft.currency.toUpperCase(),
      }),
    });
    if (!response.ok) {
      setPlanMessage(copy.saveFailed);
      return;
    }
    setPlanMessage(copy.saved);
    await refresh();
  }

  const statusText = (status: string) =>
    copy[status as keyof typeof copy] ?? status;
  const price = (minor: string | number, currency: string) =>
    new Intl.NumberFormat(language === "ar" ? "ar-MA" : "en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(minor) / 100) +
    " " +
    currency;
  const uncertainCount =
    overview?.provisioning.filter((item) => item.status === "uncertain")
      .length ?? 0;

  return (
    <main
      className="admin-shell"
      dir={language === "ar" ? "rtl" : "ltr"}
      lang={language}
    >
      <header className="admin-header">
        <div className="admin-identity">
          <span className="admin-mark">N</span>
          <div>
            <strong>+Nova</strong>
            <span>{copy.console}</span>
          </div>
        </div>
        <div className="admin-actions">
          <div
            className="admin-language-switch"
            role="group"
            aria-label="Language / اللغة"
          >
            <button
              type="button"
              className={language === "ar" ? "selected" : ""}
              aria-pressed={language === "ar"}
              onClick={() => changeLanguage("ar")}
            >
              العربية
            </button>
            <button
              type="button"
              className={language === "en" ? "selected" : ""}
              aria-pressed={language === "en"}
              onClick={() => changeLanguage("en")}
            >
              EN
            </button>
          </div>
          {signedIn && (
            <button className="quiet-button" onClick={() => void signOut()}>
              {copy.signOut}
            </button>
          )}
        </div>
      </header>

      {!signedIn ? (
        <section className="login-card">
          <div className="login-symbol">✦</div>
          <span className="eyebrow">{copy.privateAccess}</span>
          <h1>{copy.signInTitle}</h1>
          <p>{copy.signInDescription}</p>
          <form onSubmit={(event) => void signIn(event)}>
            <label>
              {copy.email}
              <input
                type="email"
                autoComplete="username"
                required
                dir="ltr"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label>
              {copy.password}
              <input
                type="password"
                autoComplete="current-password"
                required
                dir="ltr"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <button
              className="primary-button"
              disabled={loading || !supabase}
              type="submit"
            >
              {copy.signIn}
            </button>
          </form>
        </section>
      ) : (
        <>
          <section className="dashboard-hero">
            <div>
              <span className="eyebrow">
                {copy.workspace} / {copy.overview}
              </span>
              <h1>{copy.title}</h1>
              <p>{copy.subtitle}</p>
            </div>
            <div className="hero-controls">
              <span
                className={
                  "connection-pill " +
                  (overview?.panel.connected ? "online" : "offline")
                }
              >
                <i aria-hidden="true" />
                {overview?.panel.connected ? copy.connected : copy.unavailable}
              </span>
              <button
                className="quiet-button"
                onClick={() => void refresh()}
                disabled={loading}
              >
                {copy.refresh}
              </button>
            </div>
          </section>

          {overview && (
            <>
              <section className="kpi-grid" aria-label={copy.overview}>
                <article className="kpi-card accent">
                  <span className="kpi-icon">◈</span>
                  <span>{copy.credits}</span>
                  <strong>{overview.panel.credits ?? "—"}</strong>
                  <small>{copy.creditsHint}</small>
                </article>
                <article className="kpi-card">
                  <span className="kpi-icon">◎</span>
                  <span>{copy.activeSubscriptions}</span>
                  <strong>{overview.totals.activeSubscriptions}</strong>
                  <small>{copy.activeHint}</small>
                </article>
                <article className="kpi-card">
                  <span className="kpi-icon">↗</span>
                  <span>{copy.issuedLines}</span>
                  <strong>{overview.totals.completedPanelLines}</strong>
                  <small>{copy.issuedHint}</small>
                </article>
                <article className="kpi-card">
                  <span className="kpi-icon">▦</span>
                  <span>{copy.offers}</span>
                  <strong>{overview.plans.length}</strong>
                  <small>{copy.offersHint}</small>
                </article>
              </section>

              <section className="capacity-note">
                <span className="note-icon">i</span>
                <div>
                  <h2>{copy.capacityTitle}</h2>
                  <p>{copy.capacityText}</p>
                </div>
              </section>

              <div className="overview-grid">
                <section className="panel-card plans-card">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">{copy.offers}</span>
                      <h2>{copy.salesPlans}</h2>
                      <p>{copy.demoPrices}</p>
                    </div>
                    <span className="count-chip">{overview.plans.length}</span>
                  </div>
                  {overview.plans.length ? (
                    <div className="plan-list">
                      {overview.plans.map((plan) => (
                        <div className="plan-row" key={plan.code}>
                          <span className="plan-duration">
                            {plan.duration_months}{" "}
                            {plan.duration_months === 1
                              ? copy.month
                              : copy.months}
                          </span>
                          <div className="plan-name">
                            <strong>
                              {language === "ar"
                                ? plan.name_ar || plan.name_en
                                : plan.name_en}
                            </strong>
                            <small>
                              {copy.package} #{plan.bouquet_id}
                            </small>
                          </div>
                          <strong className="plan-price" dir="ltr">
                            {price(plan.amount_minor, plan.currency)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="empty-state">{copy.noPlans}</p>
                  )}
                </section>
                <section className="panel-card bouquet-card">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">NEO4K</span>
                      <h2>{copy.catalog}</h2>
                      <p>{copy.catalogHint}</p>
                    </div>
                    <span className="count-chip">
                      {overview.panel.bouquets.length}
                    </span>
                  </div>
                  {overview.panel.bouquets.length ? (
                    <div className="bouquet-list">
                      {overview.panel.bouquets.map((item) => (
                        <div className="bouquet-row" key={item.id}>
                          <span className="bouquet-icon">◈</span>
                          <strong>{item.name}</strong>
                          <code dir="ltr">#{item.id}</code>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="empty-state">{copy.noBouquets}</p>
                  )}
                </section>
              </div>

              <div className="operations-grid">
                <section className="panel-card">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">{copy.status}</span>
                      <h2>{copy.recentOrders}</h2>
                      <p>{copy.historyHint}</p>
                    </div>
                    <span className="count-chip">{overview.orders.length}</span>
                  </div>
                  {overview.orders.length ? (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>{copy.customer}</th>
                            <th>{copy.plan}</th>
                            <th>{copy.amount}</th>
                            <th>{copy.status}</th>
                            <th>{copy.created}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {overview.orders.map((order) => (
                            <tr key={order.id}>
                              <td dir="ltr">{order.customer_email}</td>
                              <td>
                                {language === "ar"
                                  ? order.plan_name_ar || order.plan_name
                                  : order.plan_name}
                              </td>
                              <td dir="ltr">
                                {price(order.amount_minor, order.currency)}
                              </td>
                              <td>
                                <span className="status-badge">
                                  {statusText(order.status)}
                                </span>
                              </td>
                              <td>{formatDate(order.created_at, language)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="empty-state">{copy.noOrders}</p>
                  )}
                </section>
                <section className="panel-card">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">
                        {copy.activeSubscriptions}
                      </span>
                      <h2>{copy.recentSubscriptions}</h2>
                    </div>
                    <span className="count-chip">
                      {overview.subscriptions.length}
                    </span>
                  </div>
                  {overview.subscriptions.length ? (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>{copy.account}</th>
                            <th>{copy.plan}</th>
                            <th>{copy.status}</th>
                            <th>{copy.ends}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {overview.subscriptions.map((subscription) => (
                            <tr key={subscription.id}>
                              <td>
                                <code dir="ltr">{subscription.user_id}</code>
                              </td>
                              <td>
                                {language === "ar"
                                  ? subscription.plan_name_ar ||
                                    subscription.plan_name
                                  : subscription.plan_name}
                              </td>
                              <td>
                                <span className="status-badge">
                                  {statusText(subscription.status)}
                                </span>
                              </td>
                              <td>
                                {formatDate(subscription.ends_at, language)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="empty-state">{copy.noSubscriptions}</p>
                  )}
                </section>
              </div>

              <section className="panel-card provisioning-card">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">NEO4K</span>
                    <h2>{copy.provisioning}</h2>
                    <p>{copy.provisioningHint}</p>
                  </div>
                  <span
                    className={
                      "count-chip " + (uncertainCount ? "attention" : "")
                    }
                  >
                    {uncertainCount}
                  </span>
                </div>
                {overview.provisioning.length ? (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>{copy.order}</th>
                          <th>{copy.status}</th>
                          <th>{copy.started}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.provisioning.map((attempt) => (
                          <tr key={attempt.order_id}>
                            <td>
                              <code dir="ltr">{attempt.order_id}</code>
                            </td>
                            <td>
                              <span
                                className={
                                  "status-badge " +
                                  (attempt.status === "uncertain"
                                    ? "attention"
                                    : "")
                                }
                              >
                                {statusText(attempt.status)}
                              </span>
                            </td>
                            <td>{formatDate(attempt.created_at, language)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="empty-state">{copy.noProvisioning}</p>
                )}
              </section>

              <details className="panel-card settings-card">
                <summary>
                  <span>
                    <span className="eyebrow">{copy.configure}</span>
                    <strong>{copy.configure}</strong>
                    <small>{copy.configureHint}</small>
                  </span>
                  <span aria-hidden="true">⌄</span>
                </summary>
                <form
                  className="plan-form"
                  onSubmit={(event) => void savePlan(event)}
                >
                  <label>
                    {copy.code}
                    <input
                      required
                      pattern="[a-z0-9][a-z0-9_-]{2,63}"
                      dir="ltr"
                      value={planDraft.code}
                      onChange={(event) =>
                        setPlanDraft({ ...planDraft, code: event.target.value })
                      }
                      placeholder="nova_monthly"
                    />
                  </label>
                  <label>
                    {copy.nameEn}
                    <input
                      required
                      value={planDraft.nameEn}
                      onChange={(event) =>
                        setPlanDraft({
                          ...planDraft,
                          nameEn: event.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    {copy.nameAr}
                    <input
                      required
                      value={planDraft.nameAr}
                      onChange={(event) =>
                        setPlanDraft({
                          ...planDraft,
                          nameAr: event.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    {copy.duration}
                    <select
                      value={planDraft.months}
                      onChange={(event) =>
                        setPlanDraft({
                          ...planDraft,
                          months: Number(event.target.value),
                        })
                      }
                    >
                      {[1, 3, 6, 12].map((months) => (
                        <option value={months} key={months}>
                          {months} {months === 1 ? copy.month : copy.months}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {copy.package}
                    <select
                      required
                      value={planDraft.bouquetId}
                      onChange={(event) =>
                        setPlanDraft({
                          ...planDraft,
                          bouquetId: event.target.value,
                        })
                      }
                    >
                      <option value="">{copy.choosePackage}</option>
                      {overview.panel.bouquets.map((item) => (
                        <option value={item.id} key={item.id}>
                          {item.name} (#{item.id})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {copy.price}
                    <input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={planDraft.amount}
                      onChange={(event) =>
                        setPlanDraft({
                          ...planDraft,
                          amount: event.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    {copy.currency}
                    <input
                      required
                      pattern="[A-Za-z]{3}"
                      maxLength={3}
                      dir="ltr"
                      value={planDraft.currency}
                      onChange={(event) =>
                        setPlanDraft({
                          ...planDraft,
                          currency: event.target.value,
                        })
                      }
                    />
                  </label>
                  <button
                    className="primary-button"
                    disabled={!overview.panel.connected}
                    type="submit"
                  >
                    {copy.save}
                  </button>
                </form>
                {planMessage && (
                  <p role="status" className="form-message">
                    {planMessage}
                  </p>
                )}
              </details>
            </>
          )}
        </>
      )}
      {loading && (
        <p className="notice" role="status">
          {copy.loading}
        </p>
      )}
      {error && (
        <p className="notice error" role="alert">
          {copy[error as keyof typeof copy] ?? error}
        </p>
      )}
    </main>
  );
}
