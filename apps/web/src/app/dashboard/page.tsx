"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MemberLoader } from "@/components/member-loader";
import { MemberPlanTickets } from "@/components/member-plan-tickets";
import { MemberShowcase } from "@/components/member-showcase";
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

export default function DashboardPage() {
  const router = useRouter();
  const { language, setLanguage, direction } = useSiteLanguage();
  const [loaderVisible, setLoaderVisible] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const isArabic = language === "ar";
  const finishLoader = useCallback(() => setLoaderVisible(false), []);

  useEffect(() => {
    const parameters = window.location.search;
    if (parameters.includes("payment=success")) {
      router.replace(`/profile${parameters}`);
      return;
    }

    const supabase = createSupabaseBrowserClient();
    void supabase.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.replace("/manage-playlist");
        return;
      }
      setSessionReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!session) router.replace("/manage-playlist");
      },
    );
    return () => listener.subscription.unsubscribe();
  }, [router]);

  return (
    <main className="site-shell member-dashboard" dir={direction}>
      {loaderVisible && <MemberLoader onComplete={finishLoader} />}
      {sessionReady && (
        <>
          <SiteHeader language={language} setLanguage={setLanguage} />
          <MemberShowcase language={language} />

          <section className="member-activation-preview" id="activate">
            <div className="activation-preview-copy">
              <span>
                <SolarIcon name="key-square-2-bold" size={14} />
                {isArabic ? "تسجيل الأجهزة" : "DEVICE SIGN-IN"}
              </span>
              <h2>
                {isArabic ? (
                  <>
                    فعّل جهازك في <em>ثوانٍ</em>
                  </>
                ) : (
                  <>
                    Sign in in <em>seconds</em>
                  </>
                )}
              </h2>
              <p>
                {isArabic
                  ? "راجع اشتراكك، ثم سجّل الدخول بالحساب نفسه في تطبيق +Nova على الهاتف أو التلفاز."
                  : "Review your subscription, then sign in with the same account on the +Nova phone or TV app."}
              </p>
              <ol>
                <li>
                  <b>01</b>
                  {isArabic
                    ? "افتح التطبيق على جهازك"
                    : "Open the app on your device"}
                </li>
                <li>
                  <b>02</b>
                  {isArabic
                    ? "افتح تطبيق +Nova"
                    : "Open the +Nova app"}
                </li>
                <li>
                  <b>03</b>
                  {isArabic
                    ? "سجّل الدخول بالحساب نفسه"
                    : "Sign in with the same account"}
                </li>
              </ol>
            </div>
            <div className="activation-code-card">
              <div className="activation-tv">
                <span>+Nova</span>
                <SolarIcon name="tv-bold" size={44} />
                <p>
                  {isArabic
                    ? "جهاز جاهز لتسجيل الدخول"
                    : "Device ready for sign-in"}
                </p>
                <strong>02:AB:CD:EF</strong>
                <small>CS-1234-ABCD</small>
              </div>
              <Link className="member-gold-button" href="/manage-playlist">
                <SolarIcon name="key-square-2-bold" />
                {isArabic ? "إدارة الأجهزة" : "Manage devices"}
              </Link>
            </div>
          </section>

          <section className="member-download-preview" id="download">
            <div className="ticket-heading">
              <span>
                <SolarIcon name="download-minimalistic-bold" size={14} />
                {isArabic ? "تحميل التطبيق" : "DOWNLOAD APPS"}
              </span>
              <h2>
                {isArabic ? (
                  <>
                    شاهد على <em>جهازك</em>
                  </>
                ) : (
                  <>
                    Watch on your <em>device</em>
                  </>
                )}
              </h2>
              <p>
                {isArabic
                  ? "حمّل تطبيق +Nova على جهازك المفضّل وسجّل دخولك بحسابك."
                  : "Download +Nova on your preferred device and sign in with your account."}
              </p>
            </div>
            <div className="download-preview-grid">
              <article>
                <div>
                  <SolarIcon name="smartphone-2-bold" size={34} />
                </div>
                <small>ANDROID</small>
                <h3>Android Mobile</h3>
                <p>{isArabic ? "للهاتف واللوحي" : "Phone and tablet"}</p>
                <Link href="/downloads">
                  {isArabic ? "تحميل التطبيق" : "Download"}
                  <SolarIcon name="download-minimalistic-bold" size={16} />
                </Link>
              </article>
              <article className="featured">
                <div>
                  <SolarIcon name="tv-bold" size={34} />
                </div>
                <small>ANDROID TV</small>
                <h3>Android TV</h3>
                <p>{isArabic ? "للشاشة الكبيرة" : "For the big screen"}</p>
                <Link href="/downloads">
                  {isArabic ? "تحميل التطبيق" : "Download"}
                  <SolarIcon name="download-minimalistic-bold" size={16} />
                </Link>
              </article>
              <article>
                <div>
                  <SolarIcon name="monitor-smartphone-bold" size={34} />
                </div>
                <small>WEB</small>
                <h3>{isArabic ? "إدارة الحساب" : "Account web"}</h3>
                <p>
                  {isArabic ? "الاشتراك والأجهزة" : "Subscriptions and devices"}
                </p>
                <Link href="/profile">
                  {isArabic ? "فتح الملف" : "Open profile"}
                  <SolarIcon name="user-circle-bold" size={16} />
                </Link>
              </article>
            </div>
          </section>

          <MemberPlanTickets language={language} />

          <section className="member-help-strip">
            <div>
              <SolarIcon name="question-circle-bold" size={25} />
              <span>
                <strong>{isArabic ? "تحتاج مساعدة؟" : "Need help?"}</strong>
                <small>
                  {isArabic
                    ? "الدعم وإجابات الأسئلة الشائعة في مكان واحد."
                    : "Support and common answers in one place."}
                </small>
              </span>
            </div>
            <Link className="member-ghost-button" href="/support">
              {isArabic ? "مركز المساعدة" : "Help center"}
            </Link>
          </section>
          <SiteFooter language={language} />
        </>
      )}
    </main>
  );
}
