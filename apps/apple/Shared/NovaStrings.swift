import Foundation

/// Arabic first, English second — the same order and the same default as
/// `js/i18n.js`, which reads `localStorage['nova-language'] || 'ar'`.
///
/// This is a two-language lookup rather than a `.strings` catalogue on purpose:
/// the app toggles language in-app without relaunching, so the choice has to be
/// a value the views observe, not the system locale.
public struct NovaStrings: Sendable {
  public let isArabic: Bool

  public init(isArabic: Bool) { self.isArabic = isArabic }

  public func callAsFunction(_ arabic: String, _ english: String) -> String {
    isArabic ? arabic : english
  }

  // Navigation
  public var home: String { self("الرئيسية", "Home") }
  public var live: String { self("المباشر", "Live") }
  public var movies: String { self("الأفلام", "Movies") }
  public var series: String { self("المسلسلات", "Series") }
  public var settings: String { self("الإعدادات", "Settings") }
  public var search: String { self("بحث", "Search") }
  public var favorites: String { self("المفضلة", "Favorites") }
  public var recent: String { self("آخر ما شاهدت", "Recently watched") }
  public var packages: String { self("الحزم", "Packages") }
  public var browse: String { self("تصفح", "Browse") }

  // Connect
  public var connectTitle: String { self("مرحباً بك في +نوفا", "Welcome to +Nova") }
  public var connectSubtitle: String {
    self("سجّل الدخول بحسابك أو استخدم قائمتك الخاصة.",
         "Sign in with your account, or use your own playlist.")
  }
  public var novaAccount: String { self("حساب +نوفا", "+Nova account") }
  public var xtream: String { self("Xtream", "Xtream") }
  public var m3u: String { self("رابط M3U", "M3U link") }
  public var activationCode: String { self("رمز التفعيل", "Activation code") }
  public var email: String { self("البريد الإلكتروني", "Email") }
  public var password: String { self("كلمة المرور", "Password") }
  public var username: String { self("اسم المستخدم", "Username") }
  public var host: String { self("عنوان الخادم", "Server address") }
  public var playlistURL: String { self("رابط القائمة", "Playlist URL") }
  public var signIn: String { self("تسجيل الدخول", "Sign in") }
  public var signOut: String { self("تسجيل الخروج", "Sign out") }
  public var connect: String { self("اتصال", "Connect") }
  public var connecting: String { self("جارٍ الاتصال…", "Connecting…") }
  public var restoring: String { self("جارٍ استعادة جلستك…", "Restoring your session…") }

  // Player
  public var play: String { self("تشغيل", "Play") }
  public var resume: String { self("متابعة", "Resume") }
  public var pause: String { self("إيقاف مؤقت", "Pause") }
  public var retry: String { self("إعادة المحاولة", "Retry") }
  public var audio: String { self("الصوت", "Audio") }
  public var subtitles: String { self("الترجمة", "Subtitles") }
  public var liveBadge: String { self("مباشر", "LIVE") }
  public var autoResume: String { self("متابعة تلقائية", "Resume automatically") }
  public var language: String { self("اللغة", "Language") }
  public var seeAll: String { self("عرض الكل", "See all") }
  public var loading: String { self("جارٍ التحميل…", "Loading…") }

  // States
  public var nothingHere: String { self("لا يوجد شيء هنا بعد", "Nothing here yet") }
  public var noResults: String { self("لا توجد نتائج", "No results") }
  public var somethingWentWrong: String { self("حدث خطأ ما", "Something went wrong") }
  public var catalogPreparing: String {
    self("مكتبتك قيد التجهيز. أعد المحاولة بعد قليل.",
         "Your library is still being prepared. Try again shortly.")
  }
  public var vlcMissing: String {
    self("هذه القناة بصيغة MPEG-TS وتحتاج محرك VLC غير المضمّن في هذه النسخة.",
         "This channel is MPEG-TS and needs the VLC engine, which is not linked in this build.")
  }
}
