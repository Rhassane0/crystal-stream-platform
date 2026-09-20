import Foundation

/// Port of `EndpointPolicy.kt`.
///
/// App Transport Security already blocks most of this, but keeping the explicit
/// check means a misconfigured base URL fails with a legible message instead of
/// an opaque `NSURLErrorAppTransportSecurityRequiresSecureConnection`.
public enum EndpointPolicy {
  /// The Kotlin allowlist plus the values a Simulator actually resolves to.
  /// `10.0.2.2` is the Android emulator's host alias; it is kept so a single
  /// staging configuration works unchanged across both platforms.
  static let localHosts: Set<String> = ["127.0.0.1", "localhost", "10.0.2.2", "::1", "0.0.0.0"]

  public enum Failure: LocalizedError, Equatable {
    case invalidURL
    case missingHostOrEmbeddedCredentials
    case insecureScheme

    public var errorDescription: String? {
      switch self {
      case .invalidURL:
        "Invalid server URL"
      case .missingHostOrEmbeddedCredentials:
        "Server URL must contain a host and no embedded credentials"
      case .insecureScheme:
        "A secure HTTPS server URL is required"
      }
    }
  }

  @discardableResult
  public static func requireAllowed(_ url: String, allowLocalHttp: Bool = false) throws -> URL {
    guard var components = URLComponents(string: url.trimmingCharacters(in: .whitespacesAndNewlines)),
          let resolved = components.url
    else { throw Failure.invalidURL }

    let scheme = components.scheme?.lowercased()
    let host = components.host?.lowercased()

    guard let host, !host.isEmpty, components.user == nil, components.password == nil else {
      throw Failure.missingHostOrEmbeddedCredentials
    }
    guard scheme == "https" || (allowLocalHttp && scheme == "http" && localHosts.contains(host)) else {
      throw Failure.insecureScheme
    }
    components.scheme = scheme
    return components.url ?? resolved
  }

  /// The playlist-side check from `PersonalIptvClient.requirePersonalUri`:
  /// http *or* https, no embedded credentials, and cleartext only when the
  /// build explicitly allows it.
  @discardableResult
  public static func requirePersonalURL(_ value: String, allowCleartext: Bool) throws -> URL {
    let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
    guard let components = URLComponents(string: trimmed), let url = components.url else {
      throw PersonalIPTVError.invalidPlaylistURL
    }
    let scheme = components.scheme?.lowercased()
    guard let host = components.host, !host.isEmpty,
          components.user == nil, components.password == nil,
          scheme == "http" || scheme == "https"
    else { throw PersonalIPTVError.invalidPlaylistURL }
    guard scheme == "https" || allowCleartext else {
      throw PersonalIPTVError.cleartextNotAllowed
    }
    return url
  }
}
