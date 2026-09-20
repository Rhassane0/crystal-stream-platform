import Foundation

/// Bounds how many provider requests are in flight at once.
///
/// `user_info.max_connections` is commonly 1, and it is tempting to read that
/// as "one HTTP request at a time". It is not — it is a limit on concurrent
/// *streams*. Measured against a real panel, four concurrent `player_api.php`
/// calls all returned 200 and finished in half the time the same four took
/// serially; the responses are 6–19 KB each. Serialising them made the fourth
/// and fifth package rail on a screen take many seconds to fill for no reason.
///
/// Some panels really do count API calls as connections and answer with a
/// non-standard 5xx (usually 512). Rather than assume the worst for everyone,
/// this starts wide and narrows to one for the rest of the session the first
/// time a panel says so — see `PersonalIPTVError.indicatesConnectionLimit`.
///
/// An `actor` alone would not bound anything: actors are reentrant, so a call
/// that suspends on `await` lets the next one straight in. This gate holds the
/// slot across the suspension.
actor ProviderGate {
  private var limit: Int
  private let floorLimit: Int
  private var active = 0
  private var waiting: [CheckedContinuation<Void, Never>] = []

  init(limit: Int = 4, floorLimit: Int = 1) {
    self.limit = max(1, limit)
    self.floorLimit = max(1, min(floorLimit, limit))
  }

  func run<Value: Sendable>(_ operation: @Sendable () async throws -> Value) async rethrows -> Value {
    await acquire()
    defer { release() }
    return try await operation()
  }

  /// Called when a panel answers with a status that means "too many
  /// connections". Drops to one at a time for the rest of the session rather
  /// than guessing per request.
  func narrowToSingleConnection() {
    guard limit > floorLimit else { return }
    limit = floorLimit
  }

  var currentLimit: Int { limit }

  private func acquire() async {
    if active < limit {
      active += 1
      return
    }
    await withCheckedContinuation { continuation in
      waiting.append(continuation)
    }
  }

  private func release() {
    // A narrowed limit may leave more in flight than the new ceiling; let those
    // drain before admitting anyone else.
    if waiting.isEmpty || active > limit {
      active -= 1
    } else {
      waiting.removeFirst().resume()
    }
  }
}
