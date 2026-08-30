"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MemberPlanTickets } from "@/components/member-plan-tickets";
import {
  SiteFooter,
  SiteHeader,
  useSiteLanguage,
} from "@/components/site-chrome";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export default function SubscriptionsPage() {
  const { language, setLanguage, direction } = useSiteLanguage();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    void supabase.auth
      .getSession()
      .then(({ data }) => setSignedIn(Boolean(data.session)));
    const { data } = supabase.auth.onAuthStateChange((_event, session) =>
      setSignedIn(Boolean(session)),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  const isArabic = language === "ar";
  return (
    <main className="site-shell member-subscriptions" dir={direction}>
      <SiteHeader language={language} setLanguage={setLanguage} />
      {signedIn === false ? (
        <section className="page-content dashboard-empty subscription-auth-gate">
          <span>{isArabic ? "الاشتراكات" : "SUBSCRIPTIONS"}</span>
          <h1>
            {isArabic ? "سجّل الدخول لعرض الباقات" : "Sign in to view packages"}
          </h1>
          <p>
            {isArabic
              ? "تفاصيل الباقات والأسعار متاحة داخل حساب العميل فقط."
              : "Package and pricing details are available inside your customer account only."}
          </p>
          <Link className="gold-button" href="/manage-playlist">
            {isArabic ? "تسجيل الدخول" : "Sign in"}
          </Link>
        </section>
      ) : signedIn === null ? (
        <section className="page-content dashboard-empty subscription-auth-gate">
          <p>
            {isArabic ? "جاري التحقق من الحساب…" : "Checking your account…"}
          </p>
        </section>
      ) : (
        <MemberPlanTickets language={language} />
      )}
      <SiteFooter language={language} />
    </main>
  );
}
