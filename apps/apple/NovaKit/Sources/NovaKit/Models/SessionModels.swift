import Foundation

// Device, session and auth payloads. These are the snake_case half of the wire
// contract — see the note in CatalogModels.swift.

public struct ActivationRequest: Codable, Hashable, Sendable {
  public let code: String
  public let deviceId: String
  public let deviceType: String

  enum CodingKeys: String, CodingKey {
    case code
    case deviceId = "device_id"
    case deviceType = "device_type"
  }

  public init(code: String, deviceId: String, deviceType: String) {
    self.code = code; self.deviceId = deviceId; self.deviceType = deviceType
  }
}

public struct ActivationResult: Codable, Hashable, Sendable {
  public let accessToken: String
  public let expiresAt: String
  public let playlists: [PlaylistSummary]

  enum CodingKeys: String, CodingKey {
    case accessToken = "access_token"
    case expiresAt = "expires_at"
    case playlists
  }

  public init(accessToken: String, expiresAt: String, playlists: [PlaylistSummary] = []) {
    self.accessToken = accessToken; self.expiresAt = expiresAt; self.playlists = playlists
  }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    accessToken = try c.decode(String.self, forKey: .accessToken)
    expiresAt = try c.decode(String.self, forKey: .expiresAt)
    playlists = try c.decodeIfPresent([PlaylistSummary].self, forKey: .playlists) ?? []
  }
}

public struct DeviceBootstrapRequest: Codable, Hashable, Sendable {
  public let installationId: String
  public let platform: String
  public let name: String
  public let appVersion: String?
  public let osVersion: String?

  enum CodingKeys: String, CodingKey {
    case installationId, platform, name, appVersion, osVersion
  }

  public init(installationId: String, platform: String, name: String, appVersion: String? = nil, osVersion: String? = nil) {
    self.installationId = installationId; self.platform = platform; self.name = name
    self.appVersion = appVersion; self.osVersion = osVersion
  }

  public func encode(to encoder: any Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    try c.encode(installationId, forKey: .installationId)
    try c.encode(platform, forKey: .platform)
    try c.encode(name, forKey: .name)
    try c.encodeIfPresent(appVersion, forKey: .appVersion)
    try c.encodeIfPresent(osVersion, forKey: .osVersion)
  }
}

public struct DeviceBootstrapResult: Codable, Hashable, Sendable {
  public let deviceId: String
  public let virtualMac: String
  public let deviceKey: String

  enum CodingKeys: String, CodingKey { case deviceId, virtualMac, deviceKey }

  public init(deviceId: String, virtualMac: String, deviceKey: String) {
    self.deviceId = deviceId; self.virtualMac = virtualMac; self.deviceKey = deviceKey
  }
}

public struct DeviceSessionRequest: Codable, Hashable, Sendable {
  public let virtualMac: String
  public let deviceKey: String

  enum CodingKeys: String, CodingKey { case virtualMac, deviceKey }

  public init(virtualMac: String, deviceKey: String) {
    self.virtualMac = virtualMac; self.deviceKey = deviceKey
  }
}

public struct DeviceSessionResult: Codable, Hashable, Sendable {
  public let status: String
  public let accessToken: String
  public let expiresAt: String
  public let subscriptionId: String
  public let sourceType: String

  enum CodingKeys: String, CodingKey {
    case status, accessToken, expiresAt, subscriptionId, sourceType
  }

  public init(status: String, accessToken: String, expiresAt: String, subscriptionId: String, sourceType: String) {
    self.status = status; self.accessToken = accessToken; self.expiresAt = expiresAt
    self.subscriptionId = subscriptionId; self.sourceType = sourceType
  }
}

public struct MobileSessionRequest: Codable, Hashable, Sendable {
  public let installationId: String
  public let platform: String
  public let name: String
  public let appVersion: String?
  public let osVersion: String?
  public let subscriptionId: String?

  enum CodingKeys: String, CodingKey {
    case installationId, platform, name, appVersion, osVersion, subscriptionId
  }

  public init(
    installationId: String, platform: String, name: String,
    appVersion: String? = nil, osVersion: String? = nil, subscriptionId: String? = nil
  ) {
    self.installationId = installationId; self.platform = platform; self.name = name
    self.appVersion = appVersion; self.osVersion = osVersion; self.subscriptionId = subscriptionId
  }

  public func encode(to encoder: any Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    try c.encode(installationId, forKey: .installationId)
    try c.encode(platform, forKey: .platform)
    try c.encode(name, forKey: .name)
    try c.encodeIfPresent(appVersion, forKey: .appVersion)
    try c.encodeIfPresent(osVersion, forKey: .osVersion)
    try c.encodeIfPresent(subscriptionId, forKey: .subscriptionId)
  }
}

public struct MobileSessionRefreshRequest: Codable, Hashable, Sendable {
  public let refreshToken: String
  public let installationId: String

  enum CodingKeys: String, CodingKey { case refreshToken, installationId }

  public init(refreshToken: String, installationId: String) {
    self.refreshToken = refreshToken; self.installationId = installationId
  }
}

public struct MobileSessionLogoutRequest: Codable, Hashable, Sendable {
  public let installationId: String
  enum CodingKeys: String, CodingKey { case installationId }
  public init(installationId: String) { self.installationId = installationId }
}

public struct MobileSessionLogoutResult: Codable, Hashable, Sendable {
  public let status: String
  public init(status: String) { self.status = status }
}

public struct MobileSessionResult: Codable, Hashable, Sendable {
  public let status: String
  public let accessToken: String
  public let refreshToken: String
  public let expiresAt: String
  public let refreshExpiresAt: String
  public let deviceId: String
  public let subscriptionId: String
  public let sourceType: String

  enum CodingKeys: String, CodingKey {
    case status, accessToken, refreshToken, expiresAt, refreshExpiresAt
    case deviceId, subscriptionId, sourceType
  }

  public init(
    status: String, accessToken: String, refreshToken: String,
    expiresAt: String, refreshExpiresAt: String,
    deviceId: String, subscriptionId: String, sourceType: String
  ) {
    self.status = status; self.accessToken = accessToken; self.refreshToken = refreshToken
    self.expiresAt = expiresAt; self.refreshExpiresAt = refreshExpiresAt
    self.deviceId = deviceId; self.subscriptionId = subscriptionId; self.sourceType = sourceType
  }
}

public struct SupabaseSession: Codable, Hashable, Sendable {
  public let accessToken: String
  public let refreshToken: String
  public let expiresIn: Int64
  public let tokenType: String

  enum CodingKeys: String, CodingKey {
    case accessToken = "access_token"
    case refreshToken = "refresh_token"
    case expiresIn = "expires_in"
    case tokenType = "token_type"
  }

  public init(accessToken: String, refreshToken: String, expiresIn: Int64, tokenType: String) {
    self.accessToken = accessToken; self.refreshToken = refreshToken
    self.expiresIn = expiresIn; self.tokenType = tokenType
  }
}

/// How the current library was opened. Restored on launch so the app never
/// flashes the login form for an account that is still valid.
public enum SessionMode: String, Codable, Sendable {
  case managed
  case playlist
  case none
}
