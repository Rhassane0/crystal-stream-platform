"use client";

import { FormEvent, useState } from "react";
import { PageIntro, SiteFooter, SiteHeader, useSiteLanguage } from "@/components/site-chrome";

const content = {
  ar: { eyebrow: "إدارة الجهاز", title: "سجّل جهاز المشاهدة", description: "أدخل عنوان MAC ومفتاح الجهاز الظاهرين داخل التطبيق لربط اشتراك IPTV بجهاز واحد.", mac: "عنوان MAC", macHint: "مثال: A1:B2:C3:D4:E5:F6", key: "مفتاح الجهاز", keyHint: "أدخل المفتاح كما يظهر في التطبيق", submit: "تسجيل الجهاز", noteTitle: "مهم قبل المتابعة", notes: ["يمكن ربط جهاز واحد فقط بكل اشتراك في نفس الوقت.", "لا يمكن للمستخدم إضافة أو تعديل قوائم التشغيل.", "المشرف يخصص اشتراك IPTV ومحتواه للجهاز بعد التحقق.", "تغيير الجهاز لاحقاً سيتطلب إلغاء ربط الجهاز الحالي."], success: "واجهة تجريبية: سيتم ربط التسجيل بالخادم في المرحلة القادمة." },
  en: { eyebrow: "Manage Playlist", title: "Register your viewing device", description: "Enter the MAC address and device key shown inside the player to connect one device to your IPTV subscription.", mac: "MAC address", macHint: "Example: A1:B2:C3:D4:E5:F6", key: "Device key", keyHint: "Enter the key exactly as shown in the app", submit: "Register device", noteTitle: "Before you continue", notes: ["Only one device can be connected to a subscription at a time.", "Customers cannot add or edit playlists.", "An administrator assigns the IPTV subscription and its content after verification.", "Changing devices later requires unlinking the current device."], success: "Preview only: server-side registration will be connected in the next phase." },
} as const;

export default function ManageDevicePage() {
  const { language, setLanguage, direction } = useSiteLanguage(); const text = content[language];
  const [shown, setShown] = useState(false); const submit = (event: FormEvent) => { event.preventDefault(); setShown(true); };
  return <main className="site-shell" dir={direction}>
    <SiteHeader language={language} setLanguage={setLanguage} />
    <PageIntro eyebrow={text.eyebrow} title={text.title} description={text.description} />
    <section className="page-content manage-layout">
      <form className="device-form" onSubmit={submit}>
        <div className="form-heading"><span>01</span><div><h2>{language === "ar" ? "بيانات الجهاز" : "Device information"}</h2><p>{language === "ar" ? "ستجد هذه البيانات في شاشة البداية داخل التطبيق." : "These values appear on the player’s welcome screen."}</p></div></div>
        <label>{text.mac}<input required inputMode="text" placeholder={text.macHint} aria-label={text.mac} /></label>
        <label>{text.key}<input required minLength={6} placeholder={text.keyHint} aria-label={text.key} /></label>
        <button className="gold-button large" type="submit">{text.submit}</button>
        {shown && <p className="form-success">✓ {text.success}</p>}
      </form>
      <aside className="rules-card"><span>ONE DEVICE</span><h2>{text.noteTitle}</h2><ul>{text.notes.map(note => <li key={note}>✓ <span>{note}</span></li>)}</ul></aside>
    </section>
    <SiteFooter language={language} />
  </main>;
}
