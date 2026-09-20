import Foundation
import OSLog

/// Everything the app must remember between launches, in the Keychain.
///
/// The persistence contract is the phone behaviour described in CLAUDE.md: a
/// playlist is saved once it loads, the last mode records whether a playlist or
/// the +Nova account was used, and the saved playlist is forgotten **only** on
/// explicit sign-out or on `credentialInactive` / HTTP 401 / 403.
public struct SessionStore: Sendable {
  private let keychain: Keychain

  public init(keychain: Keychain) {
    self.keychain = keychain
  }

  // MARK: - Device

  public var virtualMac: String? { keychain.string(forKey: KeychainKey.virtualMac) }
  public var deviceKey: String? { keychain.string(forKey: KeychainKey.deviceKey) }

  public func saveBootstrap(_ result: DeviceBootstrapResult) {
    try? keychain.set(result.virtualMac, forKey: KeychainKey.virtualMac)
    try? keychain.set(result.deviceKey, forKey: KeychainKey.deviceKey)
  }

  // MARK: - Player session (device-scoped, used for every catalog call)

  public var playerSessionToken: String? { keychain.string(forKey: KeychainKey.playerSessionToken) }
  public var playerSessionExpiry: Date? {
    keychain.string(forKey: KeychainKey.playerSessionExpiry).flatMap(NovaInstant.date(from:))
  }

  public func savePlayerSession(token: String, expiresAt: String) {
    try? keychain.set(token, forKey: KeychainKey.playerSessionToken)
    try? keychain.set(expiresAt, forKey: KeychainKey.playerSessionExpiry)
  }

  public func clearPlayerSession() {
    keychain.removeValue(forKey: KeychainKey.playerSessionToken)
    keychain.removeValue(forKey: KeychainKey.playerSessionExpiry)
  }

  // MARK: - Customer account

  public var supabaseSession: SupabaseSession? {
    keychain.json(SupabaseSession.self, forKey: KeychainKey.supabaseSession)
  }

  public func save(supabaseSession: SupabaseSession) {
    try? keychain.setJSON(supabaseSession, forKey: KeychainKey.supabaseSession)
  }

  public var mobileSession: MobileSessionResult? {
    keychain.json(MobileSessionResult.self, forKey: KeychainKey.mobileSession)
  }

  public func save(mobileSession: MobileSessionResult) {
    try? keychain.setJSON(mobileSession, forKey: KeychainKey.mobileSession)
    savePlayerSession(token: mobileSession.accessToken, expiresAt: mobileSession.expiresAt)
    save(mode: .managed)
  }

  // MARK: - Personal playlist

  public var personalPlaylist: IptvPreviewRequest? {
    keychain.json(IptvPreviewRequest.self, forKey: KeychainKey.personalPlaylist)
  }

  public func save(personalPlaylist: IptvPreviewRequest) {
    do {
      try keychain.setJSON(personalPlaylist, forKey: KeychainKey.personalPlaylist)
      Keychain.log.notice("saved personal playlist")
    } catch {
      Keychain.log.error("could not save personal playlist: \(error.localizedDescription, privacy: .public)")
    }
    save(mode: .playlist)
  }

  /// Called only for the two invalidating conditions. Anything else — a timeout,
  /// a 5xx, no network — must leave the playlist in place and show a status line.
  public func forgetPersonalPlaylist() {
    keychain.removeValue(forKey: KeychainKey.personalPlaylist)
    if lastSessionMode == .playlist { save(mode: .none) }
  }

  // MARK: - Mode

  public var lastSessionMode: SessionMode {
    keychain.string(forKey: KeychainKey.lastSessionMode)
      .flatMap(SessionMode.init(rawValue:)) ?? .none
  }

  public func save(mode: SessionMode) {
    try? keychain.set(mode.rawValue, forKey: KeychainKey.lastSessionMode)
  }

  // MARK: - Sign out

  /// Clears every credential but keeps the installation id, so the device keeps
  /// one identity for its lifetime rather than orphaning a row per sign-in.
  public func signOut() {
    keychain.removeAll(except: KeychainKey.preservedOnSignOut)
  }

  /// What the app should do on launch, before any UI is shown. The splash is
  /// held while this is `.restoring`, rather than flashing the login form.
  public func restorePlan() -> RestorePlan {
    Keychain.log.notice(
      "restorePlan mode=\(self.lastSessionMode.rawValue, privacy: .public) hasPlaylist=\(self.personalPlaylist != nil) hasSupabase=\(self.supabaseSession != nil)"
    )
    switch lastSessionMode {
    case .playlist:
      if let playlist = personalPlaylist { return .restorePlaylist(playlist) }
      return .showLogin
    case .managed:
      if let session = supabaseSession { return .restoreManaged(session) }
      return .showLogin
    case .none:
      return .showLogin
    }
  }

  public enum RestorePlan: Sendable, Equatable {
    case restorePlaylist(IptvPreviewRequest)
    case restoreManaged(SupabaseSession)
    case showLogin
  }
}
