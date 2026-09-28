"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Language } from "@/components/site-chrome";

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

type Offer = { code: string; name: string; amountMinor: number; currency: string; months: number };
const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002";

export function MemberPlanTickets({ language }: { language: Language }) {
  const isArabic = language === "ar";
  const [offers, setOffers] = useState<Offer[]>([]);
  useEffect(() => {
    let cancelled = false;
    void fetch(`${apiBaseUrl}/v1/payments/panel-offers`)
      .then(async (response) => response.ok ? (await response.json()) as Offer[] : [])
      .then((result) => { if (!cancelled) setOffers(result); })
      .catch(() => { if (!cancelled) setOffers([]); });
    return () => { cancelled = true; };
  }, []);
  return (
    <section className="member-ticket-section" id="tickets">
      <div className="ticket-glow" />
      <div className="ticket-heading">
        <span>
          <SolarIcon name="ticket-sale-bold" size={14} />
          {isArabic ? "التذاكر السينمائية" : "CINEMA TICKETS"}
        </span>
        <h2>
          {isArabic ? (
            <>
              اختر <em>تذكرتك</em>
            </>
          ) : (
            <>
              Choose your <em>ticket</em>
            </>
          )}
        </h2>
        <p>
          {isArabic
            ? "اختر المدة المناسبة واستخدم حسابك نفسه على أجهزتك."
            : "Choose a duration and use the same account on your devices."}
        </p>
      </div>
      <div className="ticket-grid">
        {offers.map((offer) => (
          <article
            className={`plan-ticket${offer.months === 6 ? " featured" : ""}`}
            key={offer.code}
          >
            <span className="ticket-notch notch-top" />
            <span className="ticket-notch notch-bottom" />
            <div className="ticket-hover-glow" />
            <div className="ticket-shine" />
            {offer.months === 6 && (
              <b className="ticket-popular">
                {isArabic ? "الأكثر طلباً ✦" : "MOST POPULAR ✦"}
              </b>
            )}
            <div className="ticket-details">
              <div className="ticket-title">
                <div>
                  <h3>{isArabic ? ({ 1: "شهر واحد", 3: "ثلاثة أشهر", 6: "ستة أشهر", 12: "سنة كاملة" } as Record<number, string>)[offer.months] ?? offer.name : offer.name}</h3>
                  <p>{offer.months} {isArabic ? "شهر" : offer.months === 1 ? "month" : "months"}</p>
                </div>
                <SolarIcon name="ticket-sale-linear" size={22} />
              </div>
              <ul>
                {(isArabic ? ["جهاز واحد", "الوصول عبر حساب +Nova"] : ["One device", "Access with your +Nova account"]).map((feature) => (
                  <li key={feature}>
                    <SolarIcon name="check-circle-bold" size={15} />
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
            <div className="ticket-price">
              <small>PRICE</small>
              <strong>{(offer.amountMinor / 100).toFixed(2)}</strong>
              <span>{offer.currency}</span>
              <i />
              <Link href="/profile">{isArabic ? "اشترك" : "Select"}</Link>
            </div>
          </article>
        ))}
      </div>
      {offers.length === 0 && <p className="ticket-security">{isArabic ? "سيتم عرض الباقات هنا عند توفرها." : "Plans will appear here when available."}</p>}
      <p className="ticket-security">
        <SolarIcon name="shield-check-bold" size={15} />
        {isArabic
          ? "دفع تجريبي آمن — بدون رسوم حقيقية في بيئة الاختبار"
          : "Secure sandbox checkout — no real charge in the test environment"}
      </p>
    </section>
  );
}
