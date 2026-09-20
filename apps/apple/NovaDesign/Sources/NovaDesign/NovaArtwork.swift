import NovaKit
import SwiftUI

/// Artwork with a deterministic tinted fallback, so a grid of items without
/// posters still looks varied instead of uniformly grey.
///
/// Memory matters here: older Apple TV hardware is tight, and the Android TV
/// app already had to cap its image cache and recover from decoder refusals.
/// `.downsampled` keeps decoded artwork near its display size.
public struct NovaArtwork: View {
  private let url: URL?
  private let title: String
  private let identifier: String
  private let cornerRadius: CGFloat
  private let maxPixel: CGFloat
  private let fitsContent: Bool

  /// `maxPixel` is the largest dimension this artwork will ever be drawn at, in
  /// pixels. It is what lets the loader decode a 1000 px poster straight down to
  /// card size instead of holding the full bitmap.
  public init(
    url: String?,
    title: String,
    identifier: String,
    cornerRadius: CGFloat = NovaRadius.md,
    maxPixel: CGFloat = 512,
    fitsContent: Bool = false
  ) {
    self.url = url.flatMap(URL.init(string:))
    self.title = title
    self.identifier = identifier
    self.cornerRadius = cornerRadius
    self.maxPixel = maxPixel
    self.fitsContent = fitsContent
  }

  public var body: some View {
    Rectangle()
      .fill(.clear)
      .overlay {
        if url != nil {
          // Cached and downsampled; see NovaImageLoader for why this is not
          // AsyncImage.
          if fitsContent {
            // Channel logos are square with their own padding — filling a 16:9
            // card crops the name straight off. Sit the logo on the tint.
            ZStack {
              fallback
              NovaRemoteImage(url: url, maxPixel: maxPixel) { Color.clear }
                .novaFitContent()
                .padding(NovaSpacing.x3)
            }
          } else {
            NovaRemoteImage(url: url, maxPixel: maxPixel) { fallback }
          }
        } else {
          fallback
        }
      }
      .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
      .overlay(
        RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
          .strokeBorder(Nova.lineSoft, lineWidth: 0.5)
      )
  }

  private var fallback: some View {
    let tint = Nova.artworkTints[CatalogPresentation.tintIndex(for: identifier)]
    return LinearGradient(colors: tint, startPoint: .topLeading, endPoint: .bottomTrailing)
      .overlay {
        Text(CatalogPresentation.monogram(for: title))
          .font(NovaFont.display)
          .foregroundStyle(Nova.paper.opacity(0.22))
      }
  }
}

/// The four card-corner badges.
public struct NovaQualityBadge: View {
  private let quality: CatalogPresentation.Quality

  public init(quality: CatalogPresentation.Quality) { self.quality = quality }

  public var body: some View {
    Text(quality.badgeText)
      .font(NovaFont.badge)
      .foregroundStyle(quality == .uhd ? Nova.goldInk : Nova.paper)
      .padding(.horizontal, 6)
      .padding(.vertical, 2)
      .background(
        quality == .uhd
          ? AnyShapeStyle(Nova.goldGradient)
          : AnyShapeStyle(Nova.inkDeep.opacity(0.72)),
        in: RoundedRectangle(cornerRadius: 6, style: .continuous)
      )
  }
}

/// Red is reserved for this pill and nothing else.
public struct NovaLivePill: View {
  private let text: String

  public init(text: String = "LIVE") { self.text = text }

  public var body: some View {
    HStack(spacing: 4) {
      Circle().fill(Nova.paper).frame(width: 5, height: 5)
      Text(text).font(NovaFont.badge)
    }
    .foregroundStyle(Nova.paper)
    .padding(.horizontal, 6)
    .padding(.vertical, 2)
    .background(Nova.alert, in: Capsule())
  }
}

public struct NovaFavoriteBadge: View {
  private let isFavorite: Bool
  private let action: () -> Void

  public init(isFavorite: Bool, action: @escaping () -> Void) {
    self.isFavorite = isFavorite
    self.action = action
  }

  public var body: some View {
    Button(action: action) {
      Image(systemName: isFavorite ? "heart.fill" : "heart")
        .font(.system(size: 12, weight: .semibold))
        .foregroundStyle(isFavorite ? Nova.gold : Nova.paper)
        .padding(5)
        .background(Nova.inkDeep.opacity(0.55), in: Circle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(isFavorite ? "Remove from favourites" : "Add to favourites")
  }
}


extension View {
  /// `NovaRemoteImage` fills by default; this makes it fit instead.
  func novaFitContent() -> some View {
    aspectRatio(contentMode: .fit)
  }
}
