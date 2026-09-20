import AppIntents
import NovaKit
import SwiftUI

/// Siri and Spotlight support.
///
/// App Intents rather than SiriKit media intents: the catalog is user-specific
/// and lives entirely on device or behind a device-scoped session, so the
/// entity query has to run in-process. App Intents also need no Siri
/// entitlement, which keeps the app buildable without a paid team.
///
/// Phrases are registered in Arabic and English because Arabic is the default
/// language of the app, not a secondary one.

// MARK: - Entity

/// One playable thing Siri can name.
struct NovaMediaEntity: AppEntity, Identifiable {
  let id: String
  let title: String
  let kind: String

  static var typeDisplayRepresentation: TypeDisplayRepresentation {
    TypeDisplayRepresentation(name: "Channel or title")
  }

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(
      title: "\(title)",
      subtitle: LocalizedStringResource(stringLiteral: kindLabel),
      image: .init(systemName: symbolName)
    )
  }

  private var kindLabel: String {
    switch kind {
    case "live": "Live channel"
    case "series": "Series"
    default: "Movie"
    }
  }

  private var symbolName: String {
    switch kind {
    case "live": "dot.radiowaves.left.and.right"
    case "series": "rectangle.stack"
    default: "film"
    }
  }

  static var defaultQuery: NovaMediaQuery { NovaMediaQuery() }
}

/// Searches whatever the app currently has loaded. In personal-playlist mode
/// that is on-device only — credentials and catalog never leave the device, and
/// Siri must not change that.
struct NovaMediaQuery: EntityStringQuery {
  @MainActor
  func entities(for identifiers: [String]) async throws -> [NovaMediaEntity] {
    NovaIntentBridge.shared.items(matchingIds: Set(identifiers))
  }

  @MainActor
  func entities(matching string: String) async throws -> [NovaMediaEntity] {
    NovaIntentBridge.shared.items(matchingTitle: string)
  }

  @MainActor
  func suggestedEntities() async throws -> [NovaMediaEntity] {
    NovaIntentBridge.shared.suggestions()
  }
}

// MARK: - Intents

/// "Play Al Jazeera on +Nova" / "شغّل الجزيرة في نوفا"
struct PlayMediaIntent: AppIntent {
  static var title: LocalizedStringResource { "Play on +Nova" }
  static var description: IntentDescription {
    IntentDescription("Plays a channel, movie or series from your +Nova library.")
  }
  static var openAppWhenRun: Bool { true }

  @Parameter(title: "Title")
  var media: NovaMediaEntity

  static var parameterSummary: some ParameterSummary {
    Summary("Play \(\.$media) on +Nova")
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    guard NovaIntentBridge.shared.play(id: media.id) else {
      throw NovaIntentError.notPlayable
    }
    return .result()
  }
}

/// "Resume watching on +Nova" / "تابع المشاهدة في نوفا"
struct ResumeWatchingIntent: AppIntent {
  static var title: LocalizedStringResource { "Resume watching" }
  static var description: IntentDescription {
    IntentDescription("Picks up the last thing you were watching in +Nova.")
  }
  static var openAppWhenRun: Bool { true }

  @MainActor
  func perform() async throws -> some IntentResult {
    guard NovaIntentBridge.shared.resumeLast() else {
      throw NovaIntentError.nothingToResume
    }
    return .result()
  }
}

/// "Open live channels in +Nova" / "افتح القنوات المباشرة في نوفا"
struct OpenSectionIntent: AppIntent {
  static var title: LocalizedStringResource { "Open a section" }
  static var description: IntentDescription {
    IntentDescription("Opens Live, Movies, Series or Favorites in +Nova.")
  }
  static var openAppWhenRun: Bool { true }

  @Parameter(title: "Section")
  var section: NovaSectionAppEnum

  static var parameterSummary: some ParameterSummary {
    Summary("Open \(\.$section) in +Nova")
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    NovaIntentBridge.shared.open(section: section)
    return .result()
  }
}

enum NovaSectionAppEnum: String, AppEnum {
  case live, movies, series, favorites

  static var typeDisplayRepresentation: TypeDisplayRepresentation {
    TypeDisplayRepresentation(name: "Section")
  }

  static var caseDisplayRepresentations: [NovaSectionAppEnum: DisplayRepresentation] {
    [
      .live: DisplayRepresentation(title: "Live channels"),
      .movies: DisplayRepresentation(title: "Movies"),
      .series: DisplayRepresentation(title: "Series"),
      .favorites: DisplayRepresentation(title: "Favorites"),
    ]
  }
}

enum NovaIntentError: Error, CustomLocalizedStringResourceConvertible {
  case notPlayable
  case nothingToResume

  var localizedStringResource: LocalizedStringResource {
    switch self {
    case .notPlayable: "That title has no stream to play."
    case .nothingToResume: "There is nothing to resume yet."
    }
  }
}

// MARK: - Shortcuts

struct NovaShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: PlayMediaIntent(),
      phrases: [
        "Play \(\.$media) on \(.applicationName)",
        "Watch \(\.$media) on \(.applicationName)",
        "شغّل \(\.$media) في \(.applicationName)",
      ],
      shortTitle: "Play",
      systemImageName: "play.fill"
    )
    AppShortcut(
      intent: ResumeWatchingIntent(),
      phrases: [
        "Resume watching on \(.applicationName)",
        "Continue watching on \(.applicationName)",
        "تابع المشاهدة في \(.applicationName)",
      ],
      shortTitle: "Resume",
      systemImageName: "play.circle"
    )
    AppShortcut(
      intent: OpenSectionIntent(),
      phrases: [
        "Open \(\.$section) in \(.applicationName)",
        "افتح \(\.$section) في \(.applicationName)",
      ],
      shortTitle: "Open",
      systemImageName: "square.grid.2x2"
    )
  }
}

// MARK: - Bridge

/// Connects intents to the live app model without either side owning the other.
@MainActor
final class NovaIntentBridge {
  static let shared = NovaIntentBridge()

  private weak var model: NovaAppModel?
  /// Set by the root view so an intent can switch tabs.
  var onOpenSection: ((NovaSectionAppEnum) -> Void)?

  func attach(_ model: NovaAppModel) {
    self.model = model
  }

  func items(matchingIds ids: Set<String>) -> [NovaMediaEntity] {
    guard let model else { return [] }
    return model.store.allItems
      .filter { ids.contains($0.id) }
      .map { NovaMediaEntity(id: $0.id, title: $0.title, kind: $0.kind) }
  }

  func items(matchingTitle query: String) -> [NovaMediaEntity] {
    guard let model else { return [] }
    let needle = query.folding(options: .diacriticInsensitive, locale: .current).lowercased()
    return model.store.allItems
      .filter {
        $0.title.folding(options: .diacriticInsensitive, locale: .current)
          .lowercased().contains(needle)
      }
      .prefix(24)
      .map { NovaMediaEntity(id: $0.id, title: $0.title, kind: $0.kind) }
  }

  /// What Siri offers before the user has typed anything: recently watched
  /// first, then whatever the catalog is showing.
  func suggestions() -> [NovaMediaEntity] {
    guard let model else { return [] }
    let recent = model.library.watchHistory.map(\.item)
    let rest = model.store.allItems.filter { $0.streamUrl != nil }
    var seen = Set<String>()
    return (recent + rest)
      .filter { seen.insert($0.mergeKey).inserted }
      .prefix(12)
      .map { NovaMediaEntity(id: $0.id, title: $0.title, kind: $0.kind) }
  }

  @discardableResult
  func play(id: String) -> Bool {
    guard let model, let item = model.store.allItems.first(where: { $0.id == id }),
          item.streamUrl != nil
    else { return false }
    model.play(item)
    return true
  }

  @discardableResult
  func resumeLast() -> Bool {
    guard let model, let entry = model.library.watchHistory.first else { return false }
    model.play(entry.item)
    return true
  }

  func open(section: NovaSectionAppEnum) {
    onOpenSection?(section)
  }
}
