"use client";

import Link from "next/link";
import {
  PageIntro,
  SiteFooter,
  SiteHeader,
  useSiteLanguage,
} from "@/components/site-chrome";
import { CrystalAnimatedBackground } from "@/components/crystal-animated-background";

const content = {
  ar: {
    eyebrow: "مركز المساعدة",
    title: "كيف يمكننا مساعدتك؟",
    description:
      "إجابات أولية عن تثبيت التطبيق، تسجيل الجهاز، وتسجيل الدخول. سيتم تحديث هذا المحتوى لاحقاً.",
    contact: "لم تجد الإجابة؟ تواصل مع فريق الدعم",
    button: "تواصل معنا",
    faqs: [
      [
        "كيف أسجّل جهازي؟",
        "افتح +Nova على الهاتف أو التلفاز وسجّل الدخول ببريد حسابك وكلمة المرور. يتم تسجيل الجهاز تلقائياً.",
      ],
      [
        "كم جهازاً يمكنني تسجيله؟",
        "يعتمد العدد على خطتك. عند بلوغ الحد، سيطلب منك التطبيق إزالة جهاز مسجل قبل إضافة جهاز جديد.",
      ],
      [
        "كيف أدخل إلى اشتراكي؟",
        "بعد تأكيد الدفع، افتح +Nova وسجّل الدخول بالحساب نفسه. لا نرسل بيانات مزود IPTV إلى العميل.",
      ],
      [
        "هل يمكنني إضافة قائمة تشغيل؟",
        "لا. يخصص النظام اشتراك IPTV المشفّر بعد الدفع؛ التطبيق مخصص للمشاهدة فقط.",
      ],
      [
        "لماذا لا تعمل قناة معيّنة؟",
        "تحقق من اتصال الإنترنت ثم تواصل مع الدعم مع اسم القناة ونوع جهازك. لن يطلب منك الدعم كلمة مرور مزود IPTV.",
      ],
    ],
  },
  en: {
    eyebrow: "Help center",
    title: "How can we help?",
    description:
      "Initial answers about installation, device registration and sign-in. This placeholder content will be revised later.",
    contact: "Still need help? Contact our support team",
    button: "Contact us",
    faqs: [
      [
        "How do I register my device?",
        "Open +Nova on your phone or TV and sign in with your account email and password. Registration is automatic.",
      ],
      [
        "How many devices can I register?",
        "The allowance depends on your plan. At capacity, the app asks you to remove a registered device before adding another.",
      ],
      [
        "How do I access my subscription?",
        "After payment is confirmed, open +Nova and sign in with the same account. IPTV provider credentials are never delivered to the customer.",
      ],
      [
        "Can I add another playlist?",
        "No. The system assigns an encrypted IPTV subscription after payment; the app is watch-only.",
      ],
      [
        "Why is one channel not working?",
        "Check your connection, then contact support with the channel name and device type. Support will never ask for an IPTV provider password.",
      ],
    ],
  },
} as const;

export default function SupportPage() {
  const { language, setLanguage, direction } = useSiteLanguage();
  const text = content[language];
  return (
    <main className="site-shell crystal-animated-page crystal-reference-page" dir={direction}>
      <SiteHeader language={language} setLanguage={setLanguage} />
      <CrystalAnimatedBackground />
      <PageIntro
        eyebrow={text.eyebrow}
        title={text.title}
        description={text.description}
      />
      <section className="page-content faq-list">
        {text.faqs.map(([question, answer], index) => (
          <details key={question}>
            <summary>
              <span>0{index + 1}</span>
              {question}
              <b>+</b>
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
      <section className="support-cta">
        <h2>{text.contact}</h2>
        <Link className="gold-button large" href="/contact">
          {text.button}
        </Link>
      </section>
      <SiteFooter language={language} />
    </main>
  );
}
