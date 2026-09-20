import Foundation

/// Port of `PersonalPlaylistRequest.kt`.
///
/// Users paste playlist links out of WhatsApp, Telegram and email, so the input
/// is rarely a clean URL. This normalises it before anything else touches it,
/// and promotes `get.php` M3U exports to the far cheaper Xtream JSON API.
///
/// Every branch here exists because a real user hit it. In particular the
/// invisible-formatting strip: copying a URL inside an Arabic paragraph embeds
/// direction markers that silently break parsing, which RTL users hit constantly.
public func optimizePersonalPlaylistRequest(_ request: IptvPreviewRequest) -> IptvPreviewRequest {
  if request.type == "xtream" {
    return IptvPreviewRequest(
      type: request.type,
      host: request.host?.novaTrimmed().novaRemovingSuffix("/"),
      username: request.username?.novaTrimmed(),
      password: request.password?.novaTrimmed(),
      url: request.url
    )
  }
  guard request.type == "m3u" else { return request }

  let copiedValue = (request.url ?? "")
    .replacingOccurrences(of: invisibleURLFormatting, with: "", options: .regularExpression)
    .novaTrimmed()

  let normalized = (markdownLinkHref(in: copiedValue) ?? copiedValue)
    .novaRemovingPrefix("<")
    .novaRemovingSuffix(">")
    .replacingOccurrences(of: "&amp;", with: "&", options: .caseInsensitive)
    .replacingOccurrences(of: "\\&", with: "&")
    .replacingOccurrences(of: "\\_", with: "_")
    .novaTrimmed()

  let normalizedRequest = IptvPreviewRequest(type: "m3u", url: normalized)

  guard let components = URLComponents(string: normalized) else { return normalizedRequest }
  guard components.path.lowercased().hasSuffix("/get.php") else { return normalizedRequest }

  let parameters = formParameters(components.percentEncodedQuery ?? "")
  guard let username = parameters["username"], !username.novaIsBlank,
        let password = parameters["password"], !password.novaIsBlank,
        let scheme = components.scheme?.lowercased(), scheme == "http" || scheme == "https",
        let hostname = components.host, !hostname.novaIsBlank
  else { return normalizedRequest }

  let port = components.port.map { ":\($0)" } ?? ""
  return IptvPreviewRequest(
    type: "xtream",
    host: "\(scheme)://\(hostname)\(port)",
    username: username,
    password: password
  )
}

// MARK: - Helpers

/// `U+200B–200F`, `U+202A–202E`, `U+2060–206F`, `U+FEFF` — zero-width spaces,
/// bidi embedding/override marks, word joiners and the BOM.
/// ICU regex syntax (`\uHHHH`), not Swift literal escapes — `\u{...}` does not
/// parse here and silently matches nothing.
private let invisibleURLFormatting = "[\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\uFEFF]"

private let markdownLinkPattern = try! NSRegularExpression(
  pattern: #"\]\(\s*<?(https?://[^)>]+)>?\s*\)\s*$"#,
  options: [.caseInsensitive]
)

private func markdownLinkHref(in value: String) -> String? {
  let range = NSRange(value.startIndex..<value.endIndex, in: value)
  guard let match = markdownLinkPattern.firstMatch(in: value, range: range),
        let hrefRange = Range(match.range(at: 1), in: value)
  else { return nil }
  return String(value[hrefRange])
}

/// Mirrors `URLDecoder.decode(..., UTF_8)`: `+` is a space and `%NN` is decoded.
/// Keys are lowercased, matching the Kotlin `lowercase(Locale.ROOT)`.
private func formParameters(_ rawQuery: String) -> [String: String] {
  var result: [String: String] = [:]
  for pair in rawQuery.split(separator: "&", omittingEmptySubsequences: true) {
    guard let separator = pair.firstIndex(of: "=") else { continue }
    let rawKey = pair[pair.startIndex..<separator]
    // `separator < 1` in Kotlin: an empty key is skipped.
    guard !rawKey.isEmpty else { continue }
    let rawValue = pair[pair.index(after: separator)...]
    let key = formDecode(String(rawKey)).lowercased()
    result[key] = formDecode(String(rawValue))
  }
  return result
}

private func formDecode(_ value: String) -> String {
  value.replacingOccurrences(of: "+", with: " ").removingPercentEncoding
    ?? value.replacingOccurrences(of: "+", with: " ")
}

extension String {
  /// Kotlin trims whitespace *and* the non-breaking space, which `.whitespaces`
  /// in Foundation already covers, plus newlines.
  func novaTrimmed() -> String {
    var set = CharacterSet.whitespacesAndNewlines
    set.insert(charactersIn: "\u{00a0}")
    return trimmingCharacters(in: set)
  }

  var novaIsBlank: Bool { novaTrimmed().isEmpty }

  func novaRemovingPrefix(_ prefix: String) -> String {
    hasPrefix(prefix) ? String(dropFirst(prefix.count)) : self
  }

  func novaRemovingSuffix(_ suffix: String) -> String {
    hasSuffix(suffix) ? String(dropLast(suffix.count)) : self
  }
}
