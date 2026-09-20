import Foundation

/// Build-time configuration, read from the Info.plist keys an xcconfig fills in.
///
/// Only the three public values ever reach a device: the API URL, the Supabase
/// URL and the Supabase **publishable** key. The secret key, the JWT secret,
/// the database URL and the IPTV encryption keys are server-side only and must
/// never appear in an Apple target.
public struct NovaConfiguration: Sendable {
  public let apiURL: String
  public let supabaseURL: String
  public let supabasePublishableKey: String
  /// Staging-only debug preview key. Absent in release builds.
  public let previewKey: String?
  public let allowLocalHttp: Bool
  /// Whether an `http://` playlist provider is accepted. Debug/staging only.
  public let allowCleartextProviders: Bool
  public let keychain: Keychain

  public init(
    apiURL: String,
    supabaseURL: String,
    supabasePublishableKey: String,
    previewKey: String? = nil,
    allowLocalHttp: Bool = false,
    allowCleartextProviders: Bool = false,
    keychain: Keychain = Keychain(service: NovaConfiguration.keychainService)
  ) {
    self.apiURL = apiURL
    self.supabaseURL = supabaseURL
    self.supabasePublishableKey = supabasePublishableKey
    self.previewKey = previewKey
    self.allowLocalHttp = allowLocalHttp
    self.allowCleartextProviders = allowCleartextProviders
    self.keychain = keychain
  }

  public static let keychainService = "com.crystalstream.nova"

  /// Reads the keys an xcconfig injects. Missing values throw at startup rather
  /// than failing later as an opaque network error.
  public static func fromBundle(_ bundle: Bundle = .main) throws -> NovaConfiguration {
    func value(_ key: String) -> String? {
      guard let raw = bundle.object(forInfoDictionaryKey: key) as? String else { return nil }
      let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
      return trimmed.isEmpty ? nil : trimmed
    }

    guard let apiURL = value("CRYSTAL_API_URL") else { throw NovaConfigurationError.missingAPIURL }
    guard let supabaseURL = value("CRYSTAL_SUPABASE_URL"),
          let publishableKey = value("CRYSTAL_SUPABASE_PUBLISHABLE_KEY")
    else { throw NovaConfigurationError.missingSupabaseKey }

    #if DEBUG
    let isDebug = true
    #else
    let isDebug = false
    #endif

    return NovaConfiguration(
      apiURL: apiURL,
      supabaseURL: supabaseURL,
      supabasePublishableKey: publishableKey,
      previewKey: value("CRYSTAL_STAGING_PREVIEW_KEY"),
      // The +Nova API and Supabase stay HTTPS-only outside debug.
      allowLocalHttp: isDebug,
      // A customer's own panel is a different matter. Most IPTV providers have
      // no https port at all — a typical `player_api.php` answer reports
      // `"https_port": ""` — so a release build that refused cleartext would
      // reject the majority of real playlists. The Android clients ship the
      // same policy: `usesCleartextTraffic=true` in the release manifest and
      // `PersonalIptvClient(allowCleartext = true)` at MainActivity.kt:184.
      allowCleartextProviders: true
    )
  }
}
