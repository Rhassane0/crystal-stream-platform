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
      VStack(spacing: NovaSpacing.x6) {
        header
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
      .padding(.vertical, NovaSpacing.x8)
      .frame(maxWidth: 520)
      .frame(maxWidth: .infinity)
    }
    .scrollDismissesKeyboard(.interactively)
  }

  private var header: some View {
    VStack(spacing: NovaSpacing.x3) {
      NovaWordmark(size: 40)
      Text(model.strings.connectTitle)
        .font(NovaFont.title)
        .foregroundStyle(Nova.paper)
      Text(model.strings.connectSubtitle)
        .font(NovaFont.body)
        .foregroundStyle(Nova.mist)
        .multilineTextAlignment(.center)
    }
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
