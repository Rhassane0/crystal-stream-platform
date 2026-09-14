/* +Nova — bilingual text swap. Every static string in the HTML carries
 * data-ar/data-en; this just flips which one is shown plus the document's
 * writing direction. No MutationObserver, no giant lookup table translating
 * live provider data (provider titles/descriptions are never touched). */

const I18N = (function () {
  let lang = localStorage.getItem('nova-language') || 'ar';

  function apply() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-ar]').forEach((el) => {
      const value = el.dataset[lang];
      if (value != null) el.textContent = value;
    });
    document.querySelectorAll('[data-ar-ph]').forEach((el) => {
      const value = lang === 'ar' ? el.dataset.arPh : el.dataset.enPh;
      if (value != null) el.placeholder = value;
    });
    document.querySelectorAll('.lang-toggle [data-lang]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.lang === lang);
    });
  }

  return {
    get lang() { return lang; },
    t(ar, en) { return lang === 'ar' ? ar : en; },
    set(next) {
      lang = next === 'en' ? 'en' : 'ar';
      localStorage.setItem('nova-language', lang);
      apply();
      Bridge.setLanguage(lang);
    },
    apply,
  };
})();
