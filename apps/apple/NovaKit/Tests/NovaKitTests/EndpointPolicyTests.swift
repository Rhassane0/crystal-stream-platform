import Foundation
import Testing
@testable import NovaKit

/// Mirrors `EndpointPolicyTest.kt`.
@Suite("Endpoint policy")
struct EndpointPolicyTests {

  @Test("accepts HTTPS")
  func acceptsHTTPS() throws {
    #expect(try EndpointPolicy.requireAllowed("https://api.example.com").host() == "api.example.com")
  }

  @Test("rejects credentials in the URL")
  func rejectsEmbeddedCredentials() {
    #expect(throws: EndpointPolicy.Failure.missingHostOrEmbeddedCredentials) {
      try EndpointPolicy.requireAllowed("https://user:pass@api.example.com")
    }
  }

  @Test("allows HTTP only for local development")
  func allowsLocalHTTP() throws {
    #expect(try EndpointPolicy.requireAllowed("http://10.0.2.2:3001", allowLocalHttp: true).host() == "10.0.2.2")
    #expect(try EndpointPolicy.requireAllowed("http://127.0.0.1:3002", allowLocalHttp: true).host() == "127.0.0.1")
    #expect(throws: EndpointPolicy.Failure.insecureScheme) {
      try EndpointPolicy.requireAllowed("http://api.example.com", allowLocalHttp: true)
    }
    // Local HTTP is off by default, including for loopback.
    #expect(throws: EndpointPolicy.Failure.insecureScheme) {
      try EndpointPolicy.requireAllowed("http://127.0.0.1:3002")
    }
  }

  @Test("rejects input that is not a URL at all")
  func rejectsGarbage() {
    #expect(throws: (any Error).self) {
      try EndpointPolicy.requireAllowed("not a url")
    }
  }
}
