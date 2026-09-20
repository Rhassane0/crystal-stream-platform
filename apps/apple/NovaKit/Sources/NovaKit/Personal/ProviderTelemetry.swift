import Foundation

/// Port of `ProviderTelemetry.kt`.

public struct M3uValidators: Hashable, Sendable {
  public let etag: String?
  public let lastModified: String?
  public init(etag: String? = nil, lastModified: String? = nil) {
    self.etag = etag; self.lastModified = lastModified
  }
}

public struct M3uResponseMetadata: Hashable, Sendable {
  public let etag: String?
  public let lastModified: String?
  public init(etag: String? = nil, lastModified: String? = nil) {
    self.etag = etag; self.lastModified = lastModified
  }
}

public struct ProviderTiming: Hashable, Sendable {
  public let operation: String
  public let dnsMillis: Int64
  public let connectMillis: Int64
  public let headersMillis: Int64
  public let parseMillis: Int64
  public let totalMillis: Int64
  public let bytesRead: Int64
  public let itemCount: Int
  public let notModified: Bool

  public init(
    operation: String, dnsMillis: Int64 = 0, connectMillis: Int64 = 0,
    headersMillis: Int64 = 0, parseMillis: Int64 = 0, totalMillis: Int64 = 0,
    bytesRead: Int64 = 0, itemCount: Int = 0, notModified: Bool = false
  ) {
    self.operation = operation; self.dnsMillis = dnsMillis
    self.connectMillis = connectMillis; self.headersMillis = headersMillis
    self.parseMillis = parseMillis; self.totalMillis = totalMillis
    self.bytesRead = bytesRead; self.itemCount = itemCount
    self.notModified = notModified
  }
}

/// Error parity with the Kotlin client. The UI treats `credentialInactive` and
/// HTTP 401/403 as "forget the saved playlist"; everything else is retryable.
public enum PersonalIPTVError: LocalizedError, Equatable {
  /// The panel answered but reports the credential as expired, disabled or banned.
  case credentialInactive
  case providerHTTP(statusCode: Int)
  case notModified
  case invalidPlaylistURL
  case cleartextNotAllowed
  case unsupportedPlaylistType
  case missingXtreamCredentials
  case invalidProviderResponse
  case emptyPlaylist
  case responseTooLarge
  case invalidIdentifier(String)
  case invalidPageRequest

  public var errorDescription: String? {
    switch self {
    case .credentialInactive:
      "Xtream credential is inactive"
    case .providerHTTP(let statusCode):
      // Xtream panels overload 5xx — 512 in particular. A panel answers 512
      // both for a credential it will not accept and for one connection too
      // many (`max_connections` in its own user_info), with an empty body
      // either way, so the message has to name both rather than guess.
      switch statusCode {
      case 401, 403:
        "The provider rejected these credentials."
      case 512:
        """
        The provider refused the connection. Check the username and password, \
        or wait for another device to stop streaming.
        """
      case 500...599:
        "The provider is not responding correctly (HTTP \(statusCode)). Try again shortly."
      default:
        "Playlist provider returned HTTP \(statusCode)"
      }
    case .notModified:
      "Playlist has not changed"
    case .invalidPlaylistURL:
      "Playlist URL must use HTTP or HTTPS and contain no embedded credentials"
    case .cleartextNotAllowed:
      "This build requires an HTTPS playlist provider"
    case .unsupportedPlaylistType:
      "Unsupported personal playlist type"
    case .missingXtreamCredentials:
      "Xtream host, username, and password are required"
    case .invalidProviderResponse:
      "The Xtream provider returned an invalid response"
    case .emptyPlaylist:
      "The M3U playlist contains no playable entries"
    case .responseTooLarge:
      "Playlist provider response is too large"
    case .invalidIdentifier(let label):
      "Invalid \(label) identifier"
    case .invalidPageRequest:
      "Unsupported catalog page request"
    }
  }

  /// A panel refusing because too much is in flight, rather than because the
  /// credential is wrong. 512 is the common spelling; it is ambiguous, which is
  /// why it narrows concurrency instead of signing anyone out.
  public var indicatesConnectionLimit: Bool {
    if case .providerHTTP(let statusCode) = self { return statusCode == 512 }
    return false
  }

  /// The two conditions that drop a saved playlist, everywhere in the app.
  ///
  /// Deliberately excludes 512: it is ambiguous between a bad credential and a
  /// connection-limit refusal, and signing a customer out because a second
  /// device happened to be streaming would be the worse failure.
  public var invalidatesSavedPlaylist: Bool {
    switch self {
    case .credentialInactive: true
    case .providerHTTP(let statusCode): statusCode == 401 || statusCode == 403
    default: false
    }
  }
}
