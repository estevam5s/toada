import SwiftUI

@main struct ToadaApp: App {
    @StateObject private var s = Servidor.eu
    var body: some Scene { WindowGroup { Group { if s.chave == nil { Entrar() } else { Casa() } }.preferredColorScheme(.dark).tint(.verde).overlay(alignment: .bottom) { if let a = s.aviso { Text(a).font(.subheadline.weight(.medium)).foregroundStyle(.black).padding(.horizontal, 18).padding(.vertical, 12).background(.white, in: .rect(cornerRadius: 8)).padding(.bottom, 130).transition(.move(edge: .bottom).combined(with: .opacity)) } }.animation(.snappy, value: s.aviso) } }
}
extension Color {
    static let verde = Color(red: 0.16, green: 0.82, blue: 0.5); static let fundo = Color(red: 0.07, green: 0.07, blue: 0.07)
    init(hex: String?) { let n = Int((hex ?? "").dropFirst(), radix: 16) ?? 0x3b403e; self.init(red: Double(n >> 16 & 255) / 255, green: Double(n >> 8 & 255) / 255, blue: Double(n & 255) / 255) }
}
struct Entrar: View {
    @State private var email = ""; @State private var senha = ""; @State private var erro: String?; @State private var indo = false
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Marca().frame(width: 48, height: 48); Text("Entre no Toada").font(.system(size: 36, weight: .black)); if let erro { Text(erro).font(.subheadline).foregroundStyle(.red) }
            campo(TextField("E-mail", text: $email).textContentType(.username).autocorrectionDisabled()); campo(SecureField("Senha", text: $senha).textContentType(.password))
            Button { indo = true; erro = nil; Task { do { try await Servidor.eu.entrar(email, senha) } catch { erro = error.localizedDescription }; indo = false } } label: { Text(indo ? "Entrando..." : "Entrar").font(.headline).foregroundStyle(.black).frame(maxWidth: .infinity, minHeight: 50).background(Color.verde, in: .capsule) }.buttonStyle(.plain).disabled(indo || email.isEmpty || senha.isEmpty)
        }.padding(24).frame(maxWidth: 440, maxHeight: .infinity).frame(maxWidth: .infinity).background(LinearGradient(colors: [Color(hex: "#17392a"), .black], startPoint: .top, endPoint: .center))
    }
    private func campo(_ v: some View) -> some View { v.textFieldStyle(.plain).padding(14).background(Color.fundo, in: .rect(cornerRadius: 6)).overlay(RoundedRectangle(cornerRadius: 6).stroke(.gray)).semCaixaAlta() }
}
struct Marca: View {
    var body: some View { Canvas { c, t in let k = t.width / 64; c.fill(Path(ellipseIn: CGRect(origin: .zero, size: t)), with: .color(.verde)); var p = Path(roundedRect: CGRect(x: 13 * k, y: 15.5 * k, width: 38 * k, height: 9.5 * k), cornerRadius: 2 * k); p.addRect(CGRect(x: 28 * k, y: 24 * k, width: 9.5 * k, height: 20 * k)); p.addEllipse(in: CGRect(x: 18 * k, y: 37.5 * k, width: 19.5 * k, height: 15.5 * k)); c.fill(p, with: .color(.black)) }.accessibilityLabel("Toada") }
}
struct Casa: View {
    @StateObject private var t = Tocador.eu; @State private var aberta = false
    var body: some View {
        TabView {
            aba { TelaInicio() }.tabItem { Label("Início", systemImage: "house.fill") }; aba { TelaBusca() }.tabItem { Label("Buscar", systemImage: "magnifyingglass") }; aba { TelaBiblioteca() }.tabItem { Label("Biblioteca", systemImage: "books.vertical.fill") }; aba { TelaBaixadas() }.tabItem { Label("Baixadas", systemImage: "arrow.down.circle.fill") }
        }.sheet(isPresented: $aberta) { TelaTocando().presentationDragIndicator(.visible) }
    }
    private func aba(@ViewBuilder _ v: () -> some View) -> some View { NavigationStack { v().navigationDestination(for: Coisa.self) { TelaColecao(x: $0) } }.safeAreaInset(edge: .bottom, spacing: 0) { if t.atual != nil { Mini { aberta = true } } } }
}
struct Mini: View {
    @ObservedObject var t = Tocador.eu; var abrir: () -> Void
    var body: some View {
        if let f = t.atual { HStack(spacing: 10) { Capa(capa: f.capa, imagem: f.imagem, lado: 42); VStack(alignment: .leading) { Text(f.titulo).font(.subheadline.weight(.semibold)).lineLimit(1); Text(f.artista).font(.caption).foregroundStyle(.secondary).lineLimit(1) }; Spacer(); Button { t.curtir(f) } label: { Image(systemName: f.curtida == true ? "checkmark.circle.fill" : "plus.circle").font(.title3).foregroundStyle(f.curtida == true ? Color.verde : .white) }.accessibilityLabel("Curtir"); Button { t.alternar() } label: { Image(systemName: t.tocando ? "pause.fill" : "play.fill").font(.title2).frame(width: 40, height: 40) }.accessibilityLabel(t.tocando ? "Pausar" : "Tocar") }.buttonStyle(.plain).padding(8).background(Color(hex: f.cor).mix(.black, 0.35), in: .rect(cornerRadius: 8)).overlay(alignment: .bottom) { GeometryReader { g in Rectangle().fill(.white).frame(width: g.size.width * (t.dur > 0 ? min(1, t.pos / t.dur) : 0), height: 2) }.frame(height: 2).padding(.horizontal, 8) }.padding(.horizontal, 8).padding(.bottom, 4).contentShape(.rect).onTapGesture(perform: abrir) }
    }
}
extension Color { func mix(_ c: Color, _ q: Double) -> Color { let a = resolve(in: .init()), b = c.resolve(in: .init()), k = Float(q); return Color(red: Double(a.red * (1 - k) + b.red * k), green: Double(a.green * (1 - k) + b.green * k), blue: Double(a.blue * (1 - k) + b.blue * k)) } }
extension View {
    @ViewBuilder func semCaixaAlta() -> some View {
        #if os(iOS)
        self.textInputAutocapitalization(.never)
        #else
        self
        #endif
    }
    @ViewBuilder func tituloPequeno() -> some View {
        #if os(iOS)
        self.navigationBarTitleDisplayMode(.inline)
        #else
        self
        #endif
    }
}
