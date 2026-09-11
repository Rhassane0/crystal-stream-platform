"use client";

import Link from "next/link";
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

const plans = {
  ar: [
    {
      name: "شهر واحد",
      note: "تجربة مرنة",
      price: "49",
      icon: "ticket-sale-linear",
      features: ["جودة 1080p", "جهاز واحد", "دخول مباشر بعد الدفع"],
    },
    {
      name: "ستة أشهر",
      note: "أفضل توازن",
      price: "199",
      icon: "crown-bold",
      featured: true,
      features: ["4K + HDR", "دعم أولوية", "أفضل قيمة شهرية"],
    },
    {
      name: "سنة كاملة",
      note: "تجربة طويلة",
      price: "349",
      icon: "users-group-rounded-linear",
      features: ["كل مميزات الباقة", "إدارة الجهاز", "دعم الحساب والمشغّل"],
    },
  ],
  en: [
    {
      name: "One month",
      note: "A flexible start",
      price: "49",
      icon: "ticket-sale-linear",
      features: ["1080p quality", "One device", "Direct sign-in after payment"],
    },
    {
      name: "Six months",
      note: "Best balance",
      price: "199",
      icon: "crown-bold",
      featured: true,
      features: ["4K + HDR", "Priority support", "Best monthly value"],
    },
    {
      name: "Full year",
      note: "Long-term access",
      price: "349",
      icon: "users-group-rounded-linear",
      features: [
        "All package features",
        "Device management",
        "Account and player support",
      ],
    },
  ],
};

export function MemberPlanTickets({ language }: { language: Language }) {
  const isArabic = language === "ar";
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
            ? "ثلاث مدد مرنة لاستخدام المشغّل وإدارة أجهزتك من حساب واحد."
            : "Three flexible periods for using the player and managing your devices from one account."}
        </p>
      </div>
      <div className="ticket-grid">
        {plans[language].map((plan) => (
          <article
            className={`plan-ticket${plan.featured ? " featured" : ""}`}
            key={plan.name}
          >
            <span className="ticket-notch notch-top" />
            <span className="ticket-notch notch-bottom" />
            <div className="ticket-hover-glow" />
            <div className="ticket-shine" />
            {plan.featured && (
              <b className="ticket-popular">
                {isArabic ? "الأكثر طلباً ✦" : "MOST POPULAR ✦"}
              </b>
            )}
            <div className="ticket-details">
              <div className="ticket-title">
                <div>
                  <h3>{plan.name}</h3>
                  <p>{plan.note}</p>
                </div>
                <SolarIcon name={plan.icon} size={22} />
              </div>
              <ul>
                {plan.features.map((feature) => (
                  <li key={feature}>
                    <SolarIcon name="check-circle-bold" size={15} />
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
            <div className="ticket-price">
              <small>PRICE</small>
              <strong>{plan.price}</strong>
              <span>{isArabic ? "ر.س" : "SAR"}</span>
              <i />
              <Link href="/profile">{isArabic ? "اشترك" : "Select"}</Link>
            </div>
          </article>
        ))}
      </div>
      <p className="ticket-security">
        <SolarIcon name="shield-check-bold" size={15} />
        {isArabic
          ? "دفع تجريبي آمن — بدون رسوم حقيقية في بيئة الاختبار"
          : "Secure sandbox checkout — no real charge in the test environment"}
      </p>
    </section>
  );
}
