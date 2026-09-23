import NovaDesign
import NovaKit
import SwiftUI

/// Sign-in. Three ways in, matching the Android app: the +Nova account, an
/// Xtream panel, or a plain M3U link. An activation code is a fourth path
/// behind the account tab.
struct ConnectView: View {
  @Environment(NovaAppModel.self) private var model

  @State private var method: Method = .account
  @State private var email = ""
  @State private var password = ""
  @State private var activationCode = ""
  @State private var host = ""
  @State private var username = ""
  @State private var providerPassword = ""
  @State private var playlistURL = ""
  @State private var isWorking = false
  @State private var errorMessage: String?

  private enum Method: String, CaseIterable, Identifiable {
    case account, xtream, m3u
    var id: String { rawValue }
  }

  var body: some View {
    ScrollView {
      VStack(spacing: 0) {
        ConnectHero()
        VStack(spacing: NovaSpacing.x6) {
          Text(model.strings.connectTitle)
            .font(NovaFont.title)
            .foregroundStyle(Nova.paper)
            .frame(maxWidth: .infinity, alignment: .leading)
          methodPicker
          fields
          actions
          if let message = errorMessage ?? connectionFailure ?? model.store.statusMessage {
            Text(message)
              .font(NovaFont.caption)
              .foregroundStyle(Nova.alert)
              .multilineTextAlignment(.center)
          }
        }
        .padding(.horizontal, NovaSpacing.gutter)
        .padding(.top, NovaSpacing.x5)
        .padding(.bottom, NovaSpacing.x8)
        .frame(maxWidth: 520)
        .frame(maxWidth: .infinity)
      }
    }
    .scrollDismissesKeyboard(.interactively)
    // The scene runs to the very top of the screen, as the section heroes do.
    .ignoresSafeArea(edges: .top)
  }

  private var methodPicker: some View {
    Picker("", selection: $method) {
      Text(model.strings.novaAccount).tag(Method.account)
      Text(model.strings.xtream).tag(Method.xtream)
      Text(model.strings.m3u).tag(Method.m3u)
    }
    .pickerStyle(.segmented)
  }

  @ViewBuilder
  private var fields: some View {
    VStack(spacing: NovaSpacing.x3) {
      switch method {
      case .account:
        NovaField(title: model.strings.email, text: $email, contentType: .emailAddress)
        NovaField(title: model.strings.password, text: $password, isSecure: true)
        NovaField(title: model.strings.activationCode, text: $activationCode)
      case .xtream:
        NovaField(title: model.strings.host, text: $host, contentType: .URL)
        NovaField(title: model.strings.username, text: $username)
        NovaField(title: model.strings.password, text: $providerPassword, isSecure: true)
      case .m3u:
        NovaField(title: model.strings.playlistURL, text: $playlistURL, contentType: .URL)
        Text(model.strings(
          "يمكنك لصق الرابط كما هو — سنتولى تنظيفه.",
          "Paste the link exactly as you copied it — we clean it up."
        ))
        .font(NovaFont.caption)
        .foregroundStyle(Nova.mist2)
        .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
  }

  private var actions: some View {
    Button {
      Task { await submit() }
    } label: {
      HStack(spacing: NovaSpacing.x2) {
        if isWorking { ProgressView().tint(Nova.goldInk) }
        Text(isWorking ? model.strings.connecting : model.strings.connect)
      }
      .frame(maxWidth: .infinity)
    }
    .buttonStyle(.novaProminent)
    .disabled(isWorking || !isValid)
  }

  /// A failed connect must say why. Without this the form simply reappears
  /// with no explanation, which is indistinguishable from a no-op.
  private var connectionFailure: String? {
    if case .failed(let message) = model.store.connection { return message }
    return nil
  }

  private var isValid: Bool {
    switch method {
    case .account:
      !activationCode.isEmpty || (!email.isEmpty && !password.isEmpty)
    case .xtream:
      !host.isEmpty && !username.isEmpty && !providerPassword.isEmpty
    case .m3u:
      !playlistURL.isEmpty
    }
  }

  private func submit() async {
    isWorking = true
    errorMessage = nil
    defer { isWorking = false }

    do {
      switch method {
      case .account:
        if activationCode.isEmpty {
          try await model.store.signIn(email: email, password: password)
        } else {
          try await model.store.redeemActivation(code: activationCode)
        }
      case .xtream:
        await model.store.loadPersonalXtream(
          host: host, username: username, password: providerPassword
        )
      case .m3u:
        await model.store.loadPersonalM3U(url: playlistURL)
      }
    } catch let error as APIError where error.isDeviceLimitReached {
      errorMessage = model.strings(
        "تم الوصول إلى الحد الأقصى للأجهزة في اشتراكك.",
        "Your subscription has reached its device limit."
      )
    } catch let error as APIError where error.isNoActiveSubscription {
      errorMessage = model.strings(
        "لا يوجد اشتراك نشط على هذا الحساب.",
        "This account has no active subscription."
      )
    } catch {
      errorMessage = error.localizedDescription
    }
  }
}

/// The sign-in backdrop.
///
/// The artwork is a quarter disc struck from the top-right corner rather than
/// a rectangular banner: the image fills the corner, sweeps down across the
/// screen on a single arc, and dissolves into the page ground along that edge
/// so there is no cut anywhere. A gold rim rides the arc and picks up the gold
/// bloom `novaGround()` already puts in that corner.
private struct ConnectHero: View {
  @Environment(NovaAppModel.self) private var model

  /// How far the arc reaches from the corner, as a multiple of the width and
  /// of the height.
  ///
  /// Horizontal is deliberately under 1: at 1.0 the disc spans the whole width
  /// and reads as a banner with a curved bottom. Short of the left edge it
  /// reads as what it is — struck out of the top-right corner.
  ///
  /// Vertical is its own number so the artwork can be given more height
  /// without dragging the arc across the screen with it. That makes the shape
  /// a quarter *ellipse*, which is the only way to have both.
  private static let reach: CGFloat = 0.9
  private static let verticalReach: CGFloat = 0.94

  var body: some View {
    ZStack(alignment: .bottomLeading) {
      artwork
      brand
    }
    .frame(maxWidth: .infinity)
    .frame(height: 470)
  }

  private var artwork: some View {
    // The fade has to end exactly where the arc does, so both radii come from
    // the measured width rather than a guess.
    GeometryReader { proxy in
      let radius = max(proxy.size.width * Self.reach, proxy.size.height * Self.verticalReach)

      ZStack {
        Color.clear
          .overlay {
            Image("hero-movies")
              .resizable()
              .scaledToFill()
              // Scenery, not the subject — the form stays the brightest thing
              // on screen.
              .opacity(0.7)
          }
          .clipShape(CornerArc(reach: Self.reach, verticalReach: Self.verticalReach))
          // Dissolve along the arc instead of ending on it. The page ground
          // underneath is not flat — it carries the gold and horizon glows and
          // the grid — so fading the image to nothing lets that come through
          // and the two become one surface.
          .mask(
            RadialGradient(
              stops: [
                .init(color: .black, location: 0),
                .init(color: .black, location: 0.58),
                .init(color: .black.opacity(0.3), location: 0.85),
                .init(color: .clear, location: 1),
              ],
              center: .init(x: 1, y: 0),
              startRadius: 0,
              endRadius: radius
            )
          )

        // The rim. Faint, and brightest where the arc leaves the top edge.
        CornerArc(reach: Self.reach, verticalReach: Self.verticalReach)
          .strokeBorder(
            LinearGradient(
              colors: [Nova.gold.opacity(0.5), Nova.gold.opacity(0.10), .clear],
              startPoint: .topTrailing,
              endPoint: .bottomLeading
            ),
            lineWidth: 1
          )

        // A bloom sitting just inside the corner, so the arc looks lit rather
        // than cut out.
        RadialGradient(
          colors: [Nova.gold.opacity(0.16), .clear],
          center: .init(x: 1, y: 0),
          startRadius: 0,
          endRadius: radius * 0.9
        )
        .blendMode(.plusLighter)
        .allowsHitTesting(false)

        // Enough shade under the status bar for the clock to stay readable
        // against a bright frame, and none lower down.
        LinearGradient(
          colors: [Nova.ink.opacity(0.45), .clear],
          startPoint: .top,
          endPoint: .center
        )
        .allowsHitTesting(false)
      }
    }
    // The corner is a physical one. Unit points and this arc are laid out in
    // the view's own space, which mirrors under Arabic — pinning the decoration
    // to LTR keeps it in the top-right in both languages, as asked.
    .environment(\.layoutDirection, .leftToRight)
  }

  private var brand: some View {
    HStack(spacing: NovaSpacing.x3) {
      NovaBrandMark(side: 52)
      VStack(alignment: .leading, spacing: 2) {
        NovaWordmark(size: 22, showsMark: false)
        Text(model.strings.connectSubtitle)
          .font(NovaFont.caption)
          .foregroundStyle(Nova.mist)
          .lineLimit(2)
      }
    }
    .padding(.horizontal, NovaSpacing.gutter)
    .padding(.bottom, NovaSpacing.x5)
  }
}

/// A quarter ellipse anchored on the top-right corner.
///
/// Built as a unit quarter circle and then scaled, which is how the horizontal
/// and vertical reach can differ without the curve losing its shape.
///
/// `InsettableShape` so it can be stroked from the inside — a plain `stroke`
/// would sit half outside the clip and show as a hairline along the screen
/// edge.
private struct CornerArc: InsettableShape {
  var reach: CGFloat
  var verticalReach: CGFloat
  var inset: CGFloat = 0

  func path(in rect: CGRect) -> Path {
    let radiusX = max(rect.width * reach - inset, 0)
    let radiusY = max(rect.height * verticalReach - inset, 0)

    var unit = Path()
    unit.move(to: .zero)
    // In view coordinates y grows downward: 90° is straight down from the
    // corner, 180° is straight back along the top edge.
    unit.addArc(
      center: .zero,
      radius: 1,
      startAngle: .degrees(90),
      endAngle: .degrees(180),
      clockwise: false
    )
    unit.closeSubpath()

    return unit
      .applying(CGAffineTransform(scaleX: radiusX, y: radiusY))
      .applying(CGAffineTransform(translationX: rect.maxX, y: rect.minY))
  }

  func inset(by amount: CGFloat) -> CornerArc {
    CornerArc(reach: reach, verticalReach: verticalReach, inset: inset + amount)
  }
}

/// A glass text field. Placeholder text stays inside so the form reads the same
/// in both directions.
struct NovaField: View {
  let title: String
  @Binding var text: String
  var isSecure = false
  var contentType: UITextContentType?

  var body: some View {
    Group {
      if isSecure {
        SecureField(title, text: $text)
      } else {
        TextField(title, text: $text)
      }
    }
    .font(NovaFont.body)
    .foregroundStyle(Nova.paper)
    .textInputAutocapitalization(.never)
    .autocorrectionDisabled()
    .textContentType(contentType)
    .keyboardType(contentType == .emailAddress ? .emailAddress : (contentType == .URL ? .URL : .default))
    .padding(.horizontal, NovaSpacing.x4)
    .padding(.vertical, NovaSpacing.x3)
    .novaGlassPanel(cornerRadius: NovaRadius.md)
  }
}
