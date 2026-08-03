"use client";

import { FormEvent, useState } from "react";
import { PageIntro, SiteFooter, SiteHeader, useSiteLanguage } from "@/components/site-chrome";

const content = {
  ar: { eyebrow: "تواصل معنا", title: "نحن هنا لمساعدتك", description: "أرسل استفسارك وسيرد عليك فريق الدعم. بيانات التواصل الحالية تجريبية وسيتم استبدالها قبل الإطلاق.", name: "الاسم الكامل", email: "البريد الإلكتروني", subject: "موضوع الرسالة", message: "كيف يمكننا مساعدتك؟", send: "إرسال الرسالة", success: "تم عرض النموذج بنجاح. سيتم ربط الإرسال الفعلي في مرحلة التكامل.", support: "دعم العملاء", hours: "يومياً، من 10 صباحاً حتى 10 مساءً", address: "الشرق الأوسط وشمال أفريقيا" },
  en: { eyebrow: "Contact us", title: "We are here to help", description: "Send your inquiry and our team will respond. Current contact details are placeholders and will be replaced before launch.", name: "Full name", email: "Email address", subject: "Subject", message: "How can we help?", send: "Send message", success: "The form preview works. Real message delivery will be connected during integration.", support: "Customer support", hours: "Daily, 10 AM to 10 PM", address: "Middle East & North Africa" },
} as const;

export default function ContactPage() {
  const { language, setLanguage, direction } = useSiteLanguage(); const text = content[language]; const [sent, setSent] = useState(false);
  const submit = (event: FormEvent) => { event.preventDefault(); setSent(true); };
  return <main className="site-shell" dir={direction}><SiteHeader language={language} setLanguage={setLanguage} /><PageIntro eyebrow={text.eyebrow} title={text.title} description={text.description} /><section className="page-content contact-layout"><div className="contact-details"><article><span>01</span><h2>{text.support}</h2><p>support@nplayer.example</p></article><article><span>02</span><h2>{language === "ar" ? "ساعات العمل" : "Working hours"}</h2><p>{text.hours}</p></article><article><span>03</span><h2>{language === "ar" ? "المنطقة" : "Region"}</h2><p>{text.address}</p></article></div><form className="contact-form" onSubmit={submit}><label>{text.name}<input required /></label><label>{text.email}<input required type="email" /></label><label>{text.subject}<input required /></label><label>{text.message}<textarea required rows={5} /></label><button className="gold-button large" type="submit">{text.send}</button>{sent && <p className="form-success">✓ {text.success}</p>}</form></section><SiteFooter language={language} /></main>;
}
