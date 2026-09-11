"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PageIntro,
  SiteFooter,
  SiteHeader,
  useSiteLanguage,
} from "@/components/site-chrome";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { CrystalAnimatedBackground } from "@/components/crystal-animated-background";

type SessionStatus = "loading" | "signedOut" | "signedIn";
type AuthMode = "signIn" | "signUp";
type MessageTone = "success" | "error";

export default function ManageDevicePage() {
  const router = useRouter();
  const { language, setLanguage, direction } = useSiteLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<MessageTone>("success");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>("loading");
  const [authMode, setAuthMode] = useState<AuthMode>("signIn");

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    void supabase.auth.getSession().then(({ data }) => {
      setSessionStatus(data.session ? "signedIn" : "signedOut");
    });
    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setSessionStatus(session ? "signedIn" : "signedOut");
      },
    );

    return () => authListener.subscription.unsubscribe();
  }, []);

  const isArabic = language === "ar";
  const copy = isArabic
    ? {
        eyebrow: "إدارة الجهاز",
        title: "أجهزتك في +Nova",
        description:
          "سجّل الدخول في تطبيق الهاتف أو التلفاز، وسيتم تسجيل الجهاز تلقائياً وبشكل آمن.",
        signIn: "تسجيل الدخول",
        signUp: "إنشاء حساب",
        createAccount: "إنشاء حساب جديد",
        forgotPassword: "نسيت كلمة المرور؟",
        email: "البريد الإلكتروني",
        password: "كلمة المرور",
        confirmPassword: "تأكيد كلمة المرور",
        authChoice: "اختر تسجيل الدخول أو إنشاء حساب",
        haveAccount: "لديك حساب بالفعل؟ تسجيل الدخول",
        needAccount: "ليس لديك حساب؟ إنشاء حساب جديد",
        passwordMismatch: "كلمتا المرور غير متطابقتين.",
        checkingSession: "جاري التحقق من تسجيل الدخول…",
      }
    : {
        eyebrow: "Manage device",
        title: "Your +Nova devices",
        description:
          "Sign in on the phone or TV app and the device will be registered automatically and securely.",
        signIn: "Sign in",
        signUp: "Create account",
        createAccount: "Create a new account",
        forgotPassword: "Forgot password?",
        email: "Email address",
        password: "Password",
        confirmPassword: "Confirm password",
        authChoice: "Choose sign in or create account",
        haveAccount: "Already have an account? Sign in",
        needAccount: "No account yet? Create one",
        passwordMismatch: "Passwords do not match.",
        checkingSession: "Checking your sign-in…",
      };

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      // Remove a token left by a previous local Supabase instance before creating a new session.
      await supabase.auth.signOut({ scope: "local" });
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;
      router.replace("/dashboard");
    } catch (error) {
      setMessageTone("error");
      setMessage(
        error instanceof Error ? error.message : "Authentication failed",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmPassword) {
      setMessageTone("error");
      setMessage(copy.passwordMismatch);
      return;
    }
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
      setMessageTone("success");
      if (data.session) {
        router.replace("/dashboard");
      } else {
        setMessage(
          isArabic
            ? "تحقق من بريدك الإلكتروني لإكمال إنشاء الحساب."
            : "Check your email to finish creating the account.",
        );
      }
    } catch (error) {
      setMessageTone("error");
      setMessage(
        error instanceof Error ? error.message : "Account creation failed",
      );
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
      setMessageTone("success");
      setMessage(
        isArabic
          ? "تم إرسال رابط إعادة تعيين كلمة المرور."
          : "Password reset link sent.",
      );
    } catch (error) {
      setMessageTone("error");
      setMessage(
        error instanceof Error ? error.message : "Password reset failed",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function selectAuthMode(mode: AuthMode) {
    setAuthMode(mode);
    setPassword("");
    setConfirmPassword("");
    setMessage("");
  }

  return (
    <main className="site-shell crystal-animated-page crystal-reference-page" dir={direction}>
      <SiteHeader language={language} setLanguage={setLanguage} />
      <CrystalAnimatedBackground />
      <PageIntro
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
      />
      <section className="page-content manage-layout">
        <div className="device-form">
          {sessionStatus === "loading" && (
            <p className="form-success" role="status">
              {copy.checkingSession}
            </p>
          )}
          {sessionStatus === "signedOut" && (
            <div className="auth-gateway">
              <div
                className="auth-mode-switch"
                role="tablist"
                aria-label={copy.authChoice}
              >
                <button
                  aria-selected={authMode === "signIn"}
                  className={authMode === "signIn" ? "active" : ""}
                  onClick={() => selectAuthMode("signIn")}
                  role="tab"
                  type="button"
                >
                  {copy.signIn}
                </button>
                <button
                  aria-selected={authMode === "signUp"}
                  className={authMode === "signUp" ? "active" : ""}
                  onClick={() => selectAuthMode("signUp")}
                  role="tab"
                  type="button"
                >
                  {copy.signUp}
                </button>
              </div>
              {authMode === "signIn" ? (
                <form onSubmit={signIn}>
                  <div className="form-heading">
                    <span>01</span>
                    <div>
                      <h2>{copy.signIn}</h2>
                    </div>
                  </div>
                  <label>
                    {copy.email}
                    <input
                      autoComplete="email"
                      required
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                  </label>
                  <label>
                    {copy.password}
                    <input
                      autoComplete="current-password"
                      required
                      type="password"
                      minLength={8}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                  </label>
                  <button
                    className="gold-button large"
                    disabled={isSubmitting}
                    type="submit"
                  >
                    {copy.signIn}
                  </button>
                  <button
                    className="text-button"
                    disabled={isSubmitting}
                    onClick={() => selectAuthMode("signUp")}
                    type="button"
                  >
                    {copy.needAccount}
                  </button>
                  <button
                    className="text-button"
                    disabled={isSubmitting || !email}
                    onClick={requestPasswordReset}
                    type="button"
                  >
                    {copy.forgotPassword}
                  </button>
                </form>
              ) : (
                <form onSubmit={signUp}>
                  <div className="form-heading">
                    <span>01</span>
                    <div>
                      <h2>{copy.createAccount}</h2>
                    </div>
                  </div>
                  <label>
                    {copy.email}
                    <input
                      autoComplete="email"
                      required
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                  </label>
                  <label>
                    {copy.password}
                    <input
                      autoComplete="new-password"
                      required
                      type="password"
                      minLength={8}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                  </label>
                  <label>
                    {copy.confirmPassword}
                    <input
                      autoComplete="new-password"
                      required
                      type="password"
                      minLength={8}
                      value={confirmPassword}
                      onChange={(event) =>
                        setConfirmPassword(event.target.value)
                      }
                    />
                  </label>
                  <button
                    className="gold-button large"
                    disabled={isSubmitting}
                    type="submit"
                  >
                    {copy.createAccount}
                  </button>
                  <button
                    className="text-button"
                    disabled={isSubmitting}
                    onClick={() => selectAuthMode("signIn")}
                    type="button"
                  >
                    {copy.haveAccount}
                  </button>
                </form>
              )}
            </div>
          )}
          {sessionStatus === "signedIn" && (
            <p className="form-success" role="status">
              ✓ {isArabic
                ? "تم تسجيل الدخول. افتح +Nova على الهاتف أو التلفاز وسجّل الدخول بالحساب نفسه؛ سيظهر الجهاز تلقائياً."
                : "You are signed in. Open +Nova on your phone or TV and use this account; the device registers automatically."}
            </p>
          )}
          {message && (
            <p
              className={`form-message ${messageTone}`}
              role={messageTone === "error" ? "alert" : "status"}
            >
              {message}
            </p>
          )}
        </div>
        <aside className="rules-card">
          <span>DEVICE SECURITY</span>
          <h2>{isArabic ? "قبل المتابعة" : "Before you continue"}</h2>
          <ul>
            <li>
              ✓{" "}
              <span>
                {isArabic
                  ? "يمكن ربط جهاز واحد فقط بكل اشتراك."
                  : "Only one active device is allowed per subscription."}
              </span>
            </li>
            <li>
              ✓{" "}
              <span>
                {isArabic
                  ? "لا تشارك كلمة مرور حسابك مع أي شخص."
                  : "Never share your account password."}
              </span>
            </li>
          </ul>
        </aside>
      </section>
      <SiteFooter language={language} />
    </main>
  );
}
