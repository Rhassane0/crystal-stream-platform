import Foundation
import OSLog
import Security

/// The iOS equivalent of `SecureAuthSessionStore.kt`.
///
/// Everything here uses `kSecAttrAccessibleAfterFirstUnlock`, never
/// `WhenUnlocked`: the background refresh task in §9 of the plan runs while the
/// device is locked, and `WhenUnlocked` fails silently there.
public struct Keychain: Sendable {
  public let service: String
  public let accessGroup: String?

  public init(service: String, accessGroup: String? = nil) {
    self.service = service
    self.accessGroup = accessGroup
  }

  public enum Failure: LocalizedError, Equatable {
    case unexpectedStatus(OSStatus)

    public var errorDescription: String? {
      switch self {
      case .unexpectedStatus(let status):
        "Keychain operation failed with status \(status)"
      }
    }
  }

  private var fallback: KeychainFileFallback { KeychainFileFallback(service: service) }

  private func baseQuery(_ key: String) -> [String: Any] {
    var query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: key,
    ]
    if let accessGroup { query[kSecAttrAccessGroup as String] = accessGroup }
    return query
  }

  public func data(forKey key: String) -> Data? {
    var query = baseQuery(key)
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne

    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecSuccess, let data = result as? Data { return data }
    if status == errSecMissingEntitlement { return fallback.data(forKey: key) }
    return nil
  }

  public func string(forKey key: String) -> String? {
    data(forKey: key).flatMap { String(data: $0, encoding: .utf8) }
  }

  static let log = Logger(subsystem: "com.crystalstream.nova", category: "keychain")

  public func set(_ data: Data, forKey key: String) throws {
    let query = baseQuery(key)
    let attributes: [String: Any] = [
      kSecValueData as String: data,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
    ]
    let status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
    switch status {
    case errSecSuccess:
      return
    case errSecItemNotFound:
      var insert = query
      insert.merge(attributes) { current, _ in current }
      let addStatus = SecItemAdd(insert as CFDictionary, nil)
      if addStatus == errSecMissingEntitlement {
        try fallback.set(data, forKey: key)
        return
      }
      guard addStatus == errSecSuccess else {
        Keychain.log.error("keychain add failed for \(key, privacy: .public): OSStatus \(addStatus)")
        throw Failure.unexpectedStatus(addStatus)
      }
    case errSecMissingEntitlement:
      try fallback.set(data, forKey: key)
    default:
      Keychain.log.error("keychain write failed for \(key, privacy: .public): OSStatus \(status)")
      throw Failure.unexpectedStatus(status)
    }
  }

  public func set(_ value: String, forKey key: String) throws {
    try set(Data(value.utf8), forKey: key)
  }

  public func setJSON(_ value: some Encodable, forKey key: String) throws {
    try set(NovaJSON.encoder.encode(value), forKey: key)
  }

  public func json<Value: Decodable>(_ type: Value.Type, forKey key: String) -> Value? {
    data(forKey: key).flatMap { try? NovaJSON.decoder.decode(type, from: $0) }
  }

  public func removeValue(forKey key: String) {
    SecItemDelete(baseQuery(key) as CFDictionary)
    fallback.removeValue(forKey: key)
  }

  /// Used by sign-out. Does not touch the installation id — that must survive a
  /// sign-out, or the server grows an orphaned device row per sign-in.
  public func removeAll(except preserved: Set<String> = []) {
    var query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecReturnAttributes as String: true,
      kSecMatchLimit as String: kSecMatchLimitAll,
    ]
    if let accessGroup { query[kSecAttrAccessGroup as String] = accessGroup }

    var result: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
          let items = result as? [[String: Any]]
    else { return }
    for item in items {
      guard let account = item[kSecAttrAccount as String] as? String,
            !preserved.contains(account)
      else { continue }
      removeValue(forKey: account)
    }
    fallback.removeAll(except: preserved)
  }
}

/// Every key the app stores. Keeping them in one place makes the sign-out
/// contract (what is cleared, what survives) reviewable at a glance.
public enum KeychainKey {
  public static let installationId = "nova.installation-id"
  public static let virtualMac = "nova.virtual-mac"
  public static let deviceKey = "nova.device-key"
  public static let playerSessionToken = "nova.player-session-token"
  public static let playerSessionExpiry = "nova.player-session-expires-at"
  public static let supabaseSession = "nova.supabase-session"
  public static let mobileSession = "nova.mobile-session"
  public static let personalPlaylist = "nova.personal-playlist"
  public static let lastSessionMode = "nova.last-session-mode"

  /// Survives sign-out so the device keeps one stable identity for its lifetime.
  public static let preservedOnSignOut: Set<String> = [installationId]
}


/// Used only when the Security framework reports `errSecMissingEntitlement`.
///
/// That happens whenever the app is not signed with a keychain access group —
/// most obviously an unsigned simulator build, which is how this was found: the
/// app silently discarded every credential and asked for the playlist again on
/// each launch, because `try?` swallowed a `-34018` on every write.
///
/// The fallback keeps the session inside the app's own container with
/// `.completeUntilFirstUserAuthentication`, matching
/// `kSecAttrAccessibleAfterFirstUnlock`: encrypted at rest by data protection,
/// removed with the app, unreadable by other apps. It is weaker than the
/// Keychain — notably it does not survive a reinstall — so it is a fallback,
/// never the primary path, and the Keychain is always tried first.
struct KeychainFileFallback {
  let service: String

  private var directory: URL? {
    guard let base = FileManager.default.urls(
      for: .applicationSupportDirectory, in: .userDomainMask
    ).first else { return nil }
    let url = base.appending(path: service, directoryHint: .isDirectory)
    if !FileManager.default.fileExists(atPath: url.path) {
      try? FileManager.default.createDirectory(
        at: url,
        withIntermediateDirectories: true,
        attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication]
      )
    }
    return url
  }

  /// Keys are arbitrary strings; hash them so they are always valid filenames.
  private func file(_ key: String) -> URL? {
    directory?.appending(path: Data(key.utf8).base64EncodedString()
      .replacingOccurrences(of: "/", with: "_"))
  }

  func data(forKey key: String) -> Data? {
    guard let file = file(key) else { return nil }
    return try? Data(contentsOf: file)
  }

  func set(_ data: Data, forKey key: String) throws {
    guard let file = file(key) else { return }
    try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }

  func removeValue(forKey key: String) {
    guard let file = file(key) else { return }
    try? FileManager.default.removeItem(at: file)
  }

  func removeAll(except preserved: Set<String>) {
    guard let directory,
          let files = try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
    else { return }
    let preservedFiles = Set(preserved.compactMap { file($0)?.lastPathComponent })
    for url in files where !preservedFiles.contains(url.lastPathComponent) {
      try? FileManager.default.removeItem(at: url)
    }
  }
}
