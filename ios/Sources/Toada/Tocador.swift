import AVFoundation
import MediaPlayer
import SwiftUI
#if os(iOS)
typealias Imagem = UIImage
#else
typealias Imagem = NSImage
#endif

/// Fila, tela bloqueada, segundo plano e histórico.
@MainActor final class Tocador: ObservableObject {
    static let eu = Tocador()
    @Published var fila: [Faixa] = []; @Published var i = 0; @Published var tocando = false; @Published var pos = 0.0; @Published var dur = 0.0; @Published var aleatorio = false; @Published var repetir = 0; @Published var contexto = ""; @Published var nome = ""; @Published var sono: Date?
    var atual: Faixa? { fila.indices.contains(i) ? fila[i] : nil }
    private let p = AVPlayer(); private var ordem: [Faixa] = []; private var ouvido = 0.0; private var ultimo = 0.0; private var vez = 0; private var fim: NSObjectProtocol?; private var obs: NSKeyValueObservation?; private var capaDe = ""

    private init() {
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, policy: .longFormAudio)
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { n in let t = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt, o = n.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0; MainActor.assumeIsolated { if t == AVAudioSession.InterruptionType.began.rawValue { Tocador.eu.pausar() } else if AVAudioSession.InterruptionOptions(rawValue: o).contains(.shouldResume) { Tocador.eu.continuar() } } }
        NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { n in let m = n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt; MainActor.assumeIsolated { if m == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { Tocador.eu.pausar() } } }
        #endif
        p.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.5, preferredTimescale: 600), queue: .main) { t in MainActor.assumeIsolated { Tocador.eu.andou(t.seconds) } }
        obs = p.observe(\.timeControlStatus) { p, _ in let s = p.timeControlStatus; Task { @MainActor in Tocador.eu.tocando = s != .paused; Tocador.eu.tela() } }
        fim = NotificationCenter.default.addObserver(forName: AVPlayerItem.didPlayToEndTimeNotification, object: nil, queue: .main) { _ in MainActor.assumeIsolated { Tocador.eu.acabou() } }
        let c = MPRemoteCommandCenter.shared(); let liga: (MPRemoteCommand, @escaping @MainActor () -> Void) -> Void = { cmd, f in cmd.addTarget { _ in MainActor.assumeIsolated { f() }; return .success } }
        liga(c.playCommand) { Tocador.eu.continuar() }; liga(c.pauseCommand) { Tocador.eu.pausar() }; liga(c.togglePlayPauseCommand) { Tocador.eu.alternar() }; liga(c.nextTrackCommand) { Tocador.eu.proxima() }; liga(c.previousTrackCommand) { Tocador.eu.anterior() }
        c.changePlaybackPositionCommand.addTarget { e in let t = (e as? MPChangePlaybackPositionCommandEvent)?.positionTime ?? 0; MainActor.assumeIsolated { Tocador.eu.ir(t) }; return .success }
    }
    static func endereco(_ f: Faixa) async throws -> URL {
        if let a = f.audio, let u = URL(string: a) { return u }; struct L: Codable { var url: String }; let l: L = try await Servidor.eu.pede("/faixas/\(f.id)/link"); let q = UserDefaults.standard.string(forKey: "qualidade") ?? "original"
        let nativo = ["mp3", "aac", "alac", "flac"].contains(f.codec ?? "") || (f.codec ?? "").hasPrefix("pcm"); let extra = q != "original" ? "&q=\(q)" : nativo && !["mka", "wma", "caf", "ogg"].contains(f.formato ?? "") ? "" : "&q=alta&forca=1"
        return URL(string: Servidor.eu.base.absoluteString + l.url + extra)!
    }
    func tocar(_ l: [Faixa], de: Int = 0, contexto: String = "", nome: String = "", misturar: Bool = false) {
        let ok = l.filter(\.toca); guard !ok.isEmpty else { return Servidor.eu.avisa(l.isEmpty ? "Não há músicas para tocar." : "Estas músicas ainda não têm arquivo.") }; anotar(); let alvo = l.indices.contains(de) ? l[de] : ok[0]; ordem = ok; aleatorio = misturar || aleatorio
        if aleatorio { let c = misturar ? ok.randomElement()! : alvo; fila = [c] + ok.filter { $0.id != c.id }.shuffled(); i = 0 } else { fila = ok; i = ok.firstIndex { $0.id == alvo.id } ?? 0 }; self.contexto = contexto; self.nome = nome; carregar()
    }
    private func carregar(de: Double? = nil) {
        guard let f = atual else { return }; vez += 1; let n = vez; ouvido = 0; pos = 0; dur = f.dur ?? 0; tela()
        Task { do { let u: URL; if let a = Baixadas.eu.arquivo(f.id) { u = a } else { u = try await Self.endereco(f) }; guard n == vez else { return }; let it = AVPlayerItem(url: u); it.audioTimePitchAlgorithm = .timeDomain; p.replaceCurrentItem(with: it); p.volume = Float(min(1, pow(10, (f.ganho ?? 0) / 20)))
            #if os(iOS)
            try? AVAudioSession.sharedInstance().setActive(true)
            #endif
            let s = de ?? (f.fim == true ? 0 : f.seg ?? 0); if s > 5 { await p.seek(to: CMTime(seconds: s, preferredTimescale: 600)) }; p.play() } catch { guard n == vez else { return }; if let k = fila.indices.first(where: { $0 > i && Baixadas.eu.tem(fila[$0].id) }) { Servidor.eu.avisa("Sem internet. Pulando para as baixadas."); i = k; carregar() } else { Servidor.eu.avisa(error.localizedDescription) } } }
    }
    func alternar() { tocando ? pausar() : continuar() }
    func pausar() { p.pause(); lembrar() }
    func continuar() { if p.currentItem == nil { carregar() } else { p.play() } }
    func proxima() { anotar(); if i + 1 < fila.count { i += 1; carregar() } else if repetir == 1 { i = 0; carregar() } else if let f = atual, !f.episodio { Task { if let r: Detalhe = try? await Servidor.eu.pede("/faixas/\(f.id)/radio?fora=" + fila.suffix(80).map(\.id).joined(separator: ",")), let l = r.faixas?.dropFirst(), !l.isEmpty { fila += l; i += 1; carregar() } else { p.pause() } } } }
    func anterior() { if pos > 3 || i == 0 { ir(0) } else { anotar(); i -= 1; carregar() } }
    func ir(_ s: Double) { pos = s; p.seek(to: CMTime(seconds: s, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero); tela() }
    func irPara(_ k: Int) { anotar(); i = k; carregar() }
    func porNaFila(_ l: [Faixa]) { let ok = l.filter(\.toca); if fila.isEmpty { tocar(ok) } else { fila.insert(contentsOf: ok, at: i + 1) }; Servidor.eu.avisa("Adicionada à fila") }
    func misturar() { guard let f = atual else { return }; aleatorio.toggle(); if aleatorio { fila = Array(fila.prefix(i + 1)) + fila.dropFirst(i + 1).shuffled() } else { fila = ordem; i = ordem.firstIndex { $0.id == f.id } ?? 0 } }
    func curtir(_ f: Faixa) { let s = !(f.curtida ?? false); for k in fila.indices where fila[k].id == f.id { fila[k].curtida = s }; Task { await Servidor.eu.manda("/curtir", ["ids": [f.id], "sim": s, "tipo": f.episodio ? "episodio" : "faixa"]) } }
    func dormir(_ min: Int?) { sono = min.map { Date().addingTimeInterval(Double($0) * 60) } }
    private func acabou() { if repetir == 2 { anotar(); ir(0); p.play() } else { proxima() } }
    private func andou(_ s: Double) { guard s.isFinite else { return }; let d = s - ultimo; ultimo = s; if d > 0 && d < 1.5 { ouvido += d }; pos = s; if let t = p.currentItem?.duration.seconds, t.isFinite { dur = t }; if let sono, sono < Date() { self.sono = nil; pausar() } }
    private func anotar() { guard let f = atual, ouvido >= 30 || ouvido >= (f.dur ?? 60) / 2, ouvido > 1 else { ouvido = 0; return }; let n = Int(ouvido); ouvido = 0; Task { await Servidor.eu.manda("/ouvi", ["tipo": f.episodio ? "episodio" : "faixa", "ref": f.id, "seg": n, "aparelho": "iPhone", "contexto": contexto]) }; lembrar() }
    private func lembrar() { guard let f = atual, f.episodio || f.tipo == "audiolivro" || (f.dur ?? 0) > 1200 else { return }; let s = pos, a = dur > 0 && dur - pos < 20; Task { await Servidor.eu.manda("/posicao", ["tipo": f.episodio ? "episodio" : "faixa", "ref": f.id, "seg": s, "fim": a]) } }
    private func tela() {
        guard let f = atual else { return }; let c = MPNowPlayingInfoCenter.default(); var x = c.nowPlayingInfo ?? [:]; x[MPMediaItemPropertyTitle] = f.titulo; x[MPMediaItemPropertyArtist] = f.artista; x[MPMediaItemPropertyAlbumTitle] = f.album ?? ""; x[MPMediaItemPropertyPlaybackDuration] = dur; x[MPNowPlayingInfoPropertyElapsedPlaybackTime] = pos; x[MPNowPlayingInfoPropertyPlaybackRate] = tocando ? 1.0 : 0.0
        if capaDe != f.id { capaDe = f.id; x[MPMediaItemPropertyArtwork] = nil; if let u = Servidor.eu.capa(f.capa) ?? f.imagem.flatMap(URL.init(string:)) { Task { if let (d, _) = try? await URLSession.shared.data(from: u), let im = Imagem(data: d), atual?.id == f.id { c.nowPlayingInfo?[MPMediaItemPropertyArtwork] = Self.arte(im) } } } }; c.nowPlayingInfo = x
    }
    nonisolated private static func arte(_ im: Imagem) -> MPMediaItemArtwork { nonisolated(unsafe) let i = im; return MPMediaItemArtwork(boundsSize: i.size) { _ in i } }
}
