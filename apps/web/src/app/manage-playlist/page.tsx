"use client";

import { FormEvent, useEffect, useState } from "react";
import { PageIntro, SiteFooter, SiteHeader, useSiteLanguage } from "@/components/site-chrome";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002";

export default function ManageDevicePage() {
  const { language, setLanguage, direction } = useSiteLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [virtualMac, setVirtualMac] = useState("");
  const [deviceKey, setDeviceKey] = useState("");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    void supabase.auth.getSession().then(({ data }) => setHasSession(Boolean(data.session)));
  }, []);

  const isArabic = language === "ar";
  const copy = isArabic
    ? {
        eyebrow: "إدارة الجهاز",
        title: "سجّل جهاز المشاهدة",
        description: "سجّل الدخول أولاً، ثم أدخل MAC ومفتاح الجهاز الظاهرين في التطبيق.",
        signIn: "تسجيل الدخول",
        signUp: "إنشاء حساب",
        forgotPassword: "نسيت كلمة المرور؟",
        email: "البريد الإلكتروني",
        password: "كلمة المرور",
        mac: "عنوان MAC",
        key: "مفتاح الجهاز",
        activate: "تفعيل الجهاز",
      }
    : {
        eyebrow: "Manage device",
        title: "Register your viewing device",
        description: "Sign in first, then enter the MAC address and device key shown in the app.",
        signIn: "Sign in",
        signUp: "Create account",
        forgotPassword: "Forgot password?",
        email: "Email address",
        password: "Password",
        mac: "MAC address",
        key: "Device key",
        activate: "Activate device",
      };

  async function getAccessToken() {
    const supabase = createSupabaseBrowserClient();
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token;
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      // Remove a token left by a previous local Supabase instance before creating a new session.
      await supabase.auth.signOut({ scope: "local" });
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      window.location.assign("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function signUp() {
    setIsSubmitting(true);
    setMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}/dashboard` },
      });
      if (error) throw error;
      setMessage(
        data.session
          ? isArabic ? "تم إنشاء الحساب وتسجيل الدخول." : "Account created and signed in."
          : isArabic ? "تحقق من بريدك الإلكتروني لإكمال إنشاء الحساب." : "Check your email to finish creating the account.",
      );
      if (data.session) window.location.assign("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Account creation failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function requestPasswordReset() {
    setIsSubmitting(true);
    setMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      setMessage(isArabic ? "تم إرسال رابط إعادة تعيين كلمة المرور." : "Password reset link sent.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Password reset failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage("");
    try {
      const accessToken = await getAccessToken();
      if (!accessToken) {
        throw new Error(isArabic ? "سجّل الدخول أولاً." : "Sign in before activating a device.");
      }
      const response = await fetch(`${apiBaseUrl}/v1/device-activations`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          virtualMac: virtualMac.trim().toUpperCase().replaceAll("-", ":"),
          deviceKey: deviceKey.trim().toUpperCase(),
        }),
      });
      if (!response.ok) {
        throw new Error(response.status === 401 ? "Your sign-in has expired." : "Device activation failed.");
      }
      const result = await response.json() as { disconnectedDevices: number };
      setMessage(
        result.disconnectedDevices > 0
          ? isArabic ? "تم التفعيل وفصل الجهاز السابق." : "Device activated; the previous device was disconnected."
          : isArabic ? "تم تفعيل الجهاز بنجاح." : "Device activated successfully.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Device activation failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="site-shell" dir={direction}>
      <SiteHeader language={language} setLanguage={setLanguage} />
      <PageIntro eyebrow={copy.eyebrow} title={copy.title} description={copy.description} />
      <section className="page-content manage-layout">
        <div className="device-form">
          {!hasSession && <form onSubmit={signIn}>
            <div className="form-heading"><span>01</span><div><h2>{copy.signIn}</h2></div></div>
            <label>{copy.email}<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label>{copy.password}<input required type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <button className="gold-button large" disabled={isSubmitting} type="submit">{copy.signIn}</button>
            <button className="text-button" disabled={isSubmitting} onClick={signUp} type="button">{copy.signUp}</button>
            <button className="text-button" disabled={isSubmitting || !email} onClick={requestPasswordReset} type="button">{copy.forgotPassword}</button>
          </form>}
          {hasSession && <p className="form-success" role="status">✓ {isArabic ? "تم تسجيل الدخول. يمكنك تفعيل الجهاز الآن." : "You are signed in. You can activate your device now."}</p>}
          <form onSubmit={activate}>
            <div className="form-heading"><span>02</span><div><h2>{copy.activate}</h2></div></div>
            <label>{copy.mac}<input required value={virtualMac} onChange={(event) => setVirtualMac(event.target.value)} placeholder="02:AB:CD:EF:12:34" /></label>
            <label>{copy.key}<input required value={deviceKey} onChange={(event) => setDeviceKey(event.target.value)} placeholder="CS-1234-ABCD-5678-EF90" /></label>
            <button className="gold-button large" disabled={isSubmitting} type="submit">{copy.activate}</button>
          </form>
          {message && <p className="form-success" role="status">{message}</p>}
        </div>
        <aside className="rules-card"><span>ONE DEVICE</span><h2>{isArabic ? "قبل المتابعة" : "Before you continue"}</h2><ul><li>✓ <span>{isArabic ? "يمكن ربط جهاز واحد فقط بكل اشتراك." : "Only one active device is allowed per subscription."}</span></li><li>✓ <span>{isArabic ? "لا تشارك مفتاح الجهاز مع أي شخص." : "Never share your device key."}</span></li></ul></aside>
      </section>
      <SiteFooter language={language} />
    </main>
  );
}
