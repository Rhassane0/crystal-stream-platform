import Foundation

/// Shared JSON coders. Every type carries explicit `CodingKeys`, so no global
/// key strategy is applied here — see the note in CatalogModels.swift.
public enum NovaJSON {
  public static let decoder: JSONDecoder = JSONDecoder()

  public static let encoder: JSONEncoder = {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.withoutEscapingSlashes]
    return encoder
  }()
}

/// Thin async wrapper over `URLSession` with the bounded-read behaviour of
/// `BackendApiClient.readBounded`: a response is streamed and abandoned as soon
/// as it passes the cap, so a hostile or broken origin cannot exhaust memory.
/// Short responses never wait for the cap to be reached.
public struct HTTPTransport: Sendable {
  public let session: URLSession

  public init(session: URLSession = HTTPTransport.defaultSession()) {
    self.session = session
  }

  public static func defaultSession(
    requestTimeout: TimeInterval = 30,
    resourceTimeout: TimeInterval = 120
  ) -> URLSession {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = requestTimeout
    configuration.timeoutIntervalForResource = resourceTimeout
    configuration.waitsForConnectivity = true
    configuration.httpAdditionalHeaders = ["Accept-Encoding": "gzip, deflate"]
    return URLSession(configuration: configuration)
  }

  /// Streams the body, enforcing `maxBytes`, and returns the raw bytes plus the
  /// response. Callers decide what a non-2xx status means.
  public func send(
    _ request: URLRequest,
    maxBytes: Int,
    label: String
  ) async throws -> (data: Data, response: HTTPURLResponse) {
    let (stream, response) = try await session.bytes(for: request)
    guard let http = response as? HTTPURLResponse else {
      throw TransportError.invalidResponse
    }
    if http.expectedContentLength > 0, http.expectedContentLength > Int64(maxBytes) {
      throw TransportError.responseTooLarge(label)
    }

    var data = Data()
    data.reserveCapacity(min(maxBytes, 64 * 1024))
    for try await byte in stream {
      data.append(byte)
      if data.count > maxBytes { throw TransportError.responseTooLarge(label) }
    }
    return (data, http)
  }
}

extension URLRequest {
  static func json(
    url: URL,
    method: String,
    body: Data? = nil,
    accessToken: String? = nil,
    extraHeaders: [String: String] = [:],
    timeout: TimeInterval = 30
  ) -> URLRequest {
    var request = URLRequest(url: url, timeoutInterval: timeout)
    request.httpMethod = method
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    if let body {
      request.httpBody = body
      request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
    }
    if let accessToken {
      request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
    }
    for (key, value) in extraHeaders {
      request.setValue(value, forHTTPHeaderField: key)
    }
    return request
  }
}
