import Foundation

/// Port of `SupabaseAuthClient.kt`. Only the publishable key ever reaches the
/// device — the secret key and JWT secret stay server-side.
public actor SupabaseAuthClient {
  private let baseURL: URL
  private let publishableKey: String
  private let transport: HTTPTransport

  private static let maxResponseBytes = 256 * 1024

  public init(
    baseURL: String,
    publishableKey: String,
    allowLocalHttp: Bool = false,
    transport: HTTPTransport = HTTPTransport()
  ) throws {
    self.baseURL = try EndpointPolicy.requireAllowed(baseURL, allowLocalHttp: allowLocalHttp)
    self.publishableKey = publishableKey
    self.transport = transport
  }

  public func signIn(email: String, password: String) async throws -> SupabaseSession {
    let payload: [String: String] = [
      "email": email.trimmingCharacters(in: .whitespacesAndNewlines),
      "password": password,
    ]
    return try await requestSession(grantType: "password", payload: payload)
  }

  public func refresh(refreshToken: String) async throws -> SupabaseSession {
    try await requestSession(grantType: "refresh_token", payload: ["refresh_token": refreshToken])
  }

  public func signOut(accessToken: String) async throws {
    try requireConfigured()
    var request = URLRequest.json(
      url: baseURL.appending(path: "/auth/v1/logout"),
      method: "POST",
      accessToken: accessToken,
      extraHeaders: ["apikey": publishableKey]
    )
    request.httpBody = Data()
    let (data, http) = try await transport.send(
      request, maxBytes: Self.maxResponseBytes, label: "Sign-out response"
    )
    guard (200..<300).contains(http.statusCode) else {
      throw APIError(statusCode: http.statusCode, responseBody: String(data: data, encoding: .utf8))
    }
  }

  private func requestSession(grantType: String, payload: [String: String]) async throws -> SupabaseSession {
    try requireConfigured()
    let url = baseURL.appending(path: "/auth/v1/token")
      .appending(queryItems: [URLQueryItem(name: "grant_type", value: grantType)])
    let request = URLRequest.json(
      url: url,
      method: "POST",
      body: try JSONSerialization.data(withJSONObject: payload),
      extraHeaders: ["apikey": publishableKey]
    )
    let (data, http) = try await transport.send(
      request, maxBytes: Self.maxResponseBytes, label: "Authentication response"
    )
    guard (200..<300).contains(http.statusCode) else {
      throw APIError(statusCode: http.statusCode, responseBody: String(data: data, encoding: .utf8))
    }
    return try NovaJSON.decoder.decode(SupabaseSession.self, from: data)
  }

  private func requireConfigured() throws {
    guard !publishableKey.isEmpty else {
      throw NovaConfigurationError.missingSupabaseKey
    }
  }
}

public enum NovaConfigurationError: LocalizedError, Equatable {
  case missingSupabaseKey
  case missingAPIURL

  public var errorDescription: String? {
    switch self {
    case .missingSupabaseKey: "Supabase publishable key is not configured"
    case .missingAPIURL: "The +Nova API URL is not configured"
    }
  }
}
