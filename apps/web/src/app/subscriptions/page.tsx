"use client";

import { PageIntro, SiteFooter, SiteHeader, useSiteLanguage } from "@/components/site-chrome";

const content = {
  ar: { eyebrow: "الاشتراكات", title: "اختر مدة اشتراكك", description: "الأسعار والمزايا التالية تجريبية. ستبدأ مدة الاشتراك فور اكتمال الدفع حتى إذا لم يتم استخدامه مباشرة.", popular: "الأكثر اختياراً", choose: "اختيار الاشتراك", currency: "ر.س", plans: [["شهر واحد", "49", "تجربة مرنة"], ["ستة أشهر", "199", "أفضل توازن"], ["سنة كاملة", "349", "أفضل قيمة"]], benefits: ["بيانات دخول خاصة باشتراكك", "جهاز واحد في الوقت نفسه", "تفعيل تلقائي بعد الدفع", "دعم فني للمشغّل والحساب"], notice: "سيتم ربط هذه الأزرار بصفحة دفع آمنة لاحقاً. لا تتم أي عملية دفع في النسخة الحالية." },
  en: { eyebrow: "Subscriptions", title: "Choose your subscription period", description: "The following prices and benefits are placeholders. The subscription period begins immediately after payment, even if it is not used right away.", popular: "Most popular", choose: "Choose subscription", currency: "SAR", plans: [["One month", "49", "A flexible start"], ["Six months", "199", "Best balance"], ["Full year", "349", "Best value"]], benefits: ["Credentials unique to your subscription", "One device at a time", "Automatic fulfilment after payment", "Player and account support"], notice: "These actions will later open secure checkout. No payment is processed in the current preview." },
} as const;

export default function SubscriptionsPage() {
  const { language, setLanguage, direction } = useSiteLanguage(); const text = content[language];
  return <main className="site-shell" dir={direction}><SiteHeader language={language} setLanguage={setLanguage} /><PageIntro eyebrow={text.eyebrow} title={text.title} description={text.description} /><section className="page-content subscription-grid">{text.plans.map(([name, price, note], index) => <article className={index === 1 ? "subscription-card featured-plan" : "subscription-card"} key={name}>{index === 1 && <span className="popular-plan">{text.popular}</span>}<small>{note}</small><h2>{name}</h2><div className="plan-price"><strong>{price}</strong><span>{text.currency}</span></div><ul>{text.benefits.map(item => <li key={item}>✓ {item}</li>)}</ul><button className={index === 1 ? "gold-button large" : "outline-button large"}>{text.choose}</button></article>)}</section><aside className="info-banner">ⓘ {text.notice}</aside><SiteFooter language={language} /></main>;
}
