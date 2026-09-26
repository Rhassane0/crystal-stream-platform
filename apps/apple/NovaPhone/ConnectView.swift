import NovaDesign
import NovaKit
import SwiftUI

/// Sign-in. Three ways in, matching the Android app: the +Nova account, an
/// Xtream panel, or a plain M3U link. An activation code is a fourth path
/// behind the account tab.
///
/// The screen is one fixed composition, not a page you scroll: full-bleed
/// artwork dissolving into the ground, the brand and a language switch along
/// the top, and the form held in the middle of what is left. It scrolls only
/// when the keyboard leaves it no room — see `body`.
struct ConnectView: View {
  @Environment(NovaAppModel.self) private var model

  @State private var isWorking = false
  @State private var errorMessage: String?
  /// Drives the gold selection pill between the three method tiles.
  @Namespace private var methodPill

  enum Method: String, CaseIterable, Identifiable {
    case account, xtream, m3u
    var id: String { rawValue }

    var symbol: String {
      switch self {
      case .account: "person.crop.circle"
      case .xtream: "server.rack"
      case .m3u: "link"
      }
    }
  }

  // The form's contents live on the app model, not in `@State`: the root is
  // re-keyed on the language, and this screen can now change the language.
  private var draft: NovaAppModel.ConnectDraft { model.connectDraft }
  private var method: Method { Method(rawValue: draft.method) ?? .account }

  private func binding(_ keyPath: WritableKeyPath<NovaAppModel.ConnectDraft, String>) -> Binding<String> {
    Binding(
      get: { model.connectDraft[keyPath: keyPath] },
      set: { model.connectDraft[keyPath: keyPath] = $0 }
    )
  }

  var body: some View {
    GeometryReader { proxy in
      // Not a scrolling page. The content is pinned to the height of the screen
      // and centred in it, and `.basedOnSize` means a view that fits does not
      // bounce or move at all — which is the whole point of the layout.
      //
      // It stays a `ScrollView` for one reason: when the keyboard is up the
      // content no longer fits, and on a short phone the Connect button would
      // otherwise be pushed off the bottom with no way to reach it.
      ScrollView {
        // One child, centred in a frame the height of the screen. Deliberately
        // not a `VStack` of `Spacer`/card/`Spacer`: `frame(minHeight:)` sizes
        // and aligns the frame, it does not stretch the stack inside it, so the
        // spacers stayed at their minimum and the card sat high with dead space
        // under it.
        //
        // The top padding is the header's room, which is also what tips the
        // card those few points below the true centre — where a centred thing
        // wants to be when something else is anchored above it.
        card
          .padding(.horizontal, NovaSpacing.gutter)
          .padding(.top, Self.headerRoom)
          .padding(.bottom, NovaSpacing.x5)
          .frame(maxWidth: .infinity, minHeight: proxy.size.height)
          // Tapping the page outside the form puts the keyboard away.
          .novaDismissesKeyboardOnBackgroundTap()
      }
      .scrollBounceBehavior(.basedOnSize)
      .scrollDismissesKeyboard(.interactively)
      // The header floats over the page rather than taking a layout slot, the
      // same way `NovaFloatingHeader` does on every other screen. As a
      // `safeAreaInset` it shifted the scroll view's content frame down while
      // the height above came from outside it, and the card was centred against
      // the wrong rectangle — which is what left it riding high.
      .overlay(alignment: .top) {
        header
          .padding(.horizontal, NovaSpacing.gutter)
          .padding(.top, NovaSpacing.x2)
      }
    }
    .background { ConnectBackdrop() }
  }

  /// Vertical room reserved above the card for the floating header.
  private static let headerRoom: CGFloat = 64

  /// The brand, and the language switch beside it.
  private var header: some View {
    HStack(spacing: NovaSpacing.x3) {
      NovaBrandMark(side: 42)
      NovaWordmark(size: 20, showsMark: false)
      Spacer(minLength: NovaSpacing.x3)
      NovaLanguageToggle()
    }
  }

  private var card: some View {
    VStack(alignment: .leading, spacing: NovaSpacing.x5) {
      VStack(alignment: .leading, spacing: NovaSpacing.x2) {
        Text(model.strings.connectTitle)
          .font(NovaFont.title)
          .foregroundStyle(Nova.paper)
        Text(model.strings.connectSubtitle)
          .font(NovaFont.caption)
          .foregroundStyle(Nova.mist)
          .fixedSize(horizontal: false, vertical: true)
      }
      .frame(maxWidth: .infinity, alignment: .leading)

      methodPicker
      fields
      actions

      if let message = errorMessage ?? connectionFailure ?? model.store.statusMessage {
        Text(message)
          .font(NovaFont.caption)
          .foregroundStyle(Nova.alert)
          .multilineTextAlignment(.leading)
          .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .padding(NovaSpacing.x5)
    // And so does tapping the card itself anywhere that is not a control.
    .novaDismissesKeyboardOnBackgroundTap()
    .novaGlassPanel(cornerRadius: NovaRadius.xl)
    .novaCinematicEdge(cornerRadius: NovaRadius.xl, intensity: 0.8)
    .frame(maxWidth: 520)
  }

  /// Three tiles rather than a segmented control.
  ///
  /// These are the three products, not three settings — an icon and a name each
  /// says what you are choosing, and a segmented control cannot carry either.
  /// The gold selection slides between them.
  private var methodPicker: some View {
    HStack(spacing: NovaSpacing.x2) {
      ForEach(Method.allCases) { value in
        methodTile(value)
      }
    }
  }

  private func methodTile(_ value: Method) -> some View {
    let isSelected = method == value
    let shape = RoundedRectangle(cornerRadius: NovaRadius.md, style: .continuous)

    return Button {
      withAnimation(.spring(response: 0.32, dampingFraction: 0.82)) {
        model.connectDraft.method = value.rawValue
      }
    } label: {
      VStack(spacing: NovaSpacing.x2) {
        Image(systemName: value.symbol)
          .font(.system(size: 17, weight: .semibold))
        Text(title(for: value))
          .font(NovaFont.badge)
          .lineLimit(1)
          .minimumScaleFactor(0.7)
      }
      .foregroundStyle(isSelected ? Nova.goldInk : Nova.paper)
      .frame(maxWidth: .infinity)
      .padding(.vertical, NovaSpacing.x3)
      .padding(.horizontal, NovaSpacing.x1)
      .background {
        if isSelected {
          shape.fill(Nova.goldGradient)
            .matchedGeometryEffect(id: "method", in: methodPill)
        } else {
          shape.fill(Nova.panel.opacity(0.55))
            .overlay(shape.strokeBorder(Nova.lineSoft, lineWidth: 0.5))
        }
      }
      .contentShape(shape)
    }
    .buttonStyle(.plain)
    .accessibilityLabel(title(for: value))
    .accessibilityAddTraits(isSelected ? [.isSelected, .isButton] : .isButton)
  }

  private func title(for value: Method) -> String {
    switch value {
    case .account: model.strings.novaAccount
    case .xtream: model.strings.xtream
    case .m3u: model.strings.m3u
    }
  }

  @ViewBuilder
  private var fields: some View {
    VStack(spacing: NovaSpacing.x3) {
      switch method {
      case .account:
        // The activation code is an alternative to email + password, not a
        // third thing to fill in. Showing all three at once asked for more than
        // the form actually needs and made the choice invisible.
        if draft.usesActivationCode {
          NovaField(title: model.strings.activationCode, text: binding(\.activationCode))
        } else {
          NovaField(
            title: model.strings.email, text: binding(\.email), contentType: .emailAddress
          )
          NovaField(title: model.strings.password, text: binding(\.password), isSecure: true)
        }
        Button {
          withAnimation(.easeInOut(duration: 0.2)) {
            model.connectDraft.usesActivationCode.toggle()
          }
        } label: {
          Text(draft.usesActivationCode
            ? model.strings("الدخول بالبريد وكلمة المرور", "Use email and password")
            : model.strings("لديّ رمز تفعيل", "I have an activation code"))
            .font(NovaFont.caption)
            .foregroundStyle(Nova.gold)
        }
        .buttonStyle(.plain)
        .frame(maxWidth: .infinity, alignment: .leading)

      case .xtream:
        NovaField(title: model.strings.host, text: binding(\.host), contentType: .URL)
        NovaField(title: model.strings.username, text: binding(\.username))
        NovaField(
          title: model.strings.password, text: binding(\.providerPassword), isSecure: true
        )

      case .m3u:
        NovaField(
          title: model.strings.playlistURL, text: binding(\.playlistURL), contentType: .URL
        )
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
    .opacity(isValid ? 1 : 0.55)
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
      draft.usesActivationCode
        ? !draft.activationCode.isEmpty
        : (!draft.email.isEmpty && !draft.password.isEmpty)
    case .xtream:
      !draft.host.isEmpty && !draft.username.isEmpty && !draft.providerPassword.isEmpty
    case .m3u:
      !draft.playlistURL.isEmpty
    }
  }

  private func submit() async {
    isWorking = true
    errorMessage = nil
    defer { isWorking = false }

    do {
      switch method {
      case .account:
        if draft.usesActivationCode {
          try await model.store.redeemActivation(code: draft.activationCode)
        } else {
          try await model.store.signIn(email: draft.email, password: draft.password)
        }
      case .xtream:
        await model.store.loadPersonalXtream(
          host: draft.host, username: draft.username, password: draft.providerPassword
        )
      case .m3u:
        await model.store.loadPersonalM3U(url: draft.playlistURL)
      }
      // Credentials do not outlive the form that collected them.
      if model.store.connection == .connected { model.connectDraft = .init() }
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

/// Arabic / English, on the sign-in screen.
///
/// The app is Arabic-first and remembers the choice, but until now the only
/// switch was in Settings — which is behind signing in. Someone who cannot read
/// the form had no way of reaching the control that fixes it.
struct NovaLanguageToggle: View {
  @Environment(NovaAppModel.self) private var model
  @Namespace private var pill

  var body: some View {
    HStack(spacing: 2) {
      option("العربية", code: "ar")
      option("English", code: "en")
    }
    .padding(3)
    .background(Nova.inkDeep.opacity(0.75), in: Capsule())
    .overlay(Capsule().strokeBorder(Nova.goldLine.opacity(0.45), lineWidth: 0.5))
    // A language switch is a pair of labels in two scripts, not running text:
    // it keeps its order in both directions, the way the wordmark does.
    .environment(\.layoutDirection, .leftToRight)
  }

  private func option(_ label: String, code: String) -> some View {
    let isSelected = model.language == code
    return Button {
      withAnimation(.spring(response: 0.3, dampingFraction: 0.85)) {
        model.language = code
      }
    } label: {
      Text(label)
        .font(NovaFont.badge)
        .foregroundStyle(isSelected ? Nova.goldInk : Nova.mist)
        .padding(.horizontal, NovaSpacing.x3)
        .padding(.vertical, 6)
        .background {
          if isSelected {
            Capsule().fill(Nova.goldGradient)
              .matchedGeometryEffect(id: "language", in: pill)
          }
        }
        .contentShape(Capsule())
    }
    .buttonStyle(.plain)
    .accessibilityAddTraits(isSelected ? [.isSelected, .isButton] : .isButton)
  }
}

/// The sign-in backdrop.
///
/// Full-bleed artwork down the top three-quarters of the screen, dissolving to
/// nothing before it reaches the foot — so there is no edge anywhere. The
/// previous version cut the image to a quarter ellipse off the top-right corner
/// with a gold rim riding the curve, which drew a hard line across the screen
/// and boxed the artwork into a fraction of it. A rectangle bleeding off three
/// sides has only one edge to hide, and a vertical mask hides it completely.
///
/// The ground underneath (`novaGround()`) is not flat — it carries the gold and
/// horizon blooms and the grid — so fading the image to *transparent* rather
/// than to a colour is what lets the two read as one surface.
private struct ConnectBackdrop: View {
  /// How far down the screen the artwork reaches before the mask has finished
  /// with it.
  private static let coverage: CGFloat = 0.82

  var body: some View {
    GeometryReader { proxy in
      ZStack(alignment: .top) {
        Image("hero-movies")
          .resizable()
          .scaledToFill()
          .frame(width: proxy.size.width, height: proxy.size.height * Self.coverage)
          .clipped()
          // Scenery, not the subject — the form stays the brightest thing on
          // screen.
          .opacity(0.85)
          .mask(
            LinearGradient(
              stops: [
                .init(color: .black, location: 0),
                .init(color: .black, location: 0.38),
                .init(color: .black.opacity(0.55), location: 0.68),
                .init(color: .black.opacity(0.16), location: 0.87),
                .init(color: .clear, location: 1),
              ],
              startPoint: .top,
              endPoint: .bottom
            )
          )

        // Just enough shade under the status bar for the clock to stay readable
        // against a bright frame, and none lower down — any more and the part
        // of the artwork that is actually visible is the part being dimmed.
        LinearGradient(
          colors: [Nova.inkDeep.opacity(0.6), .clear],
          startPoint: .top,
          endPoint: .bottom
        )
        .frame(height: proxy.size.height * 0.14)
      }
      .frame(width: proxy.size.width, height: proxy.size.height, alignment: .top)
    }
    .ignoresSafeArea()
    // Decoration. It must never take a tap meant for the form in front of it.
    .allowsHitTesting(false)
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
