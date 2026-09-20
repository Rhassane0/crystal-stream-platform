import Foundation

/// Mirror of `ApiException` — the status code is preserved because the UI
/// branches on 401/403 (sign out) and 202 (catalog still preparing).
public struct APIError: LocalizedError, Equatable, Sendable {
  public let statusCode: Int
  public let responseBody: String?

  public init(statusCode: Int, responseBody: String? = nil) {
    self.statusCode = statusCode
    self.responseBody = responseBody
  }

  /// The `code` field of a JSON error body, when there is one.
  public var errorCode: String? {
    guard let responseBody, let data = responseBody.data(using: .utf8),
          let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    else { return nil }
    return object["code"] as? String
  }

  /// 202 means the backend is still building the catalog. It is retryable, not
  /// a failure, and must never be decoded as a snapshot.
  public var isCatalogPreparing: Bool { statusCode == 202 }

  /// The two statuses that invalidate a stored session.
  public var isAuthenticationFailure: Bool { statusCode == 401 || statusCode == 403 }

  public var isDeviceLimitReached: Bool { statusCode == 409 }
  public var isNoActiveSubscription: Bool { statusCode == 404 }

  public var errorDescription: String? {
    "API request failed with status \(statusCode)"
  }
}

public enum TransportError: LocalizedError, Equatable {
  case responseTooLarge(String)
  case invalidResponse

  public var errorDescription: String? {
    switch self {
    case .responseTooLarge(let label): "\(label) is too large"
    case .invalidResponse: "The server returned a response that could not be read"
    }
  }
}
