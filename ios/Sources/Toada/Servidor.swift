import Foundation
import Security

struct Artista: Codable, Hashable { var chave: String; var nome: String }
struct Faixa: Codable, Hashable, Identifiable {
    var id: String; var classe: String?; var titulo: String; var artista: String; var artistas: [Artista]?; var album: String?; var album_id: String?
    var dur: Double?; var capa: String?; var cor: String?; var imagem: String?; var codec: String?; var formato: String?; var n: Int?; var curtida: Bool?; var tem_letra: Bool?; var tipo: String?; var ganho: Double?
    var audio: String?; var seg: Double?; var fim: Bool?; var descricao: String?; var podcast: String?; var item: String?
    var toca: Bool { classe != "fora" }; var episodio: Bool { classe == "episodio" }
    static func == (a: Faixa, b: Faixa) -> Bool { a.id == b.id && a.curtida == b.curtida && a.item == b.item }
    func hash(into h: inout Hasher) { h.combine(id) }
}
struct Coisa: Codable, Hashable, Identifiable {
    var id: String; var classe: String?; var nome: String?; var titulo: String?; var artista: String?; var autor: String?; var descricao: String?; var capa: String?; var cor: String?; var imagem: String?; var mosaico: [String]?
    var total: Int?; var ano: Int?; var tipo: String?; var fixado: Double?; var usada: Double?; var seguindo: Bool?; var n: Int?
    var rotulo: String { nome ?? titulo ?? "" }; var chave: String { "\(classe ?? ""):\(id)" }
    var linha: String { switch classe { case "album": return [tipo ?? "Álbum", artista].compactMap { $0 }.joined(separator: " • "); case "artista": return "Artista"; case "podcast": return "Podcast"; case "audiolivro": return "Audiolivro"; case "mistura": return descricao ?? ""; default: return "Playlist • \(total ?? 0) músicas" } }
}
struct Detalhe: Codable { var id: String?; var nome: String?; var titulo: String?; var descricao: String?; var artista: String?; var capa: String?; var cor: String?; var imagem: String?; var mosaico: [String]?; var faixas: [Faixa]?; var episodios: [Faixa]?; var populares: [Faixa]?; var albuns: [Coisa]?; var singles: [Coisa]?; var ouvidas: Int?; var seguindo: Bool? }
struct Inicio: Codable { var atalhos: [Coisa]; var playlists: [Coisa]; var feito: [Coisa]; var recentes: [Coisa]; var albuns: [Coisa]; var artistas: [Coisa]; var podcasts: [Coisa]; var audiolivros: [Coisa]; var total: Int }
struct Estante: Codable { var itens: [Coisa] }
struct Achados: Codable { var faixas: [Faixa]; var albuns: [Coisa]; var artistas: [Coisa]; var playlists: [Coisa]; var podcasts: [Coisa] }
struct Verso: Codable { var t: Double; var l: String }
struct Letra: Codable { var linhas: [Verso]?; var texto: String? }
struct Falha: LocalizedError { var texto: String; var errorDescription: String? { texto } }

/// Conversa com o servidor. A chave da sessão fica no Keychain, nunca em arquivo.
@MainActor final class Servidor: ObservableObject {
    static let eu = Servidor()
    @Published var chave: String? = Cofre.ler()
    @Published var aviso: String?
    var base: URL { URL(string: UserDefaults.standard.string(forKey: "servidor") ?? "https://toada.77-216-203-35.sslip.io")! }

    func pede<T: Decodable>(_ rota: String, _ metodo: String = "GET", _ corpo: [String: Any]? = nil, como: T.Type = T.self) async throws -> T {
        guard let url = URL(string: base.absoluteString + "/api" + rota) else { throw Falha(texto: "Endereço inválido.") }
        var r = URLRequest(url: url, timeoutInterval: 25); r.httpMethod = metodo
        if let chave { r.setValue("Bearer " + chave, forHTTPHeaderField: "Authorization") } else { r.setValue(base.absoluteString, forHTTPHeaderField: "Origin") }
        if let corpo { r.httpBody = try JSONSerialization.data(withJSONObject: corpo); r.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let (d, resp): (Data, URLResponse); do { (d, resp) = try await URLSession.shared.data(for: r) } catch is CancellationError { throw CancellationError() } catch { throw Falha(texto: "Sem conexão com o servidor.") }
        let st = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if st == 401 && rota != "/entrar" { sair() }
        guard st == 200 else { throw Falha(texto: ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any])?["erro"] as? String ?? "Algo falhou. Tente de novo.") }
        if metodo == "GET", rota.hasPrefix("/inicio") || rota.hasPrefix("/biblioteca") { try? d.write(to: guardado(rota)) }
        return try JSONDecoder().decode(T.self, from: d)
    }
    struct Nada: Codable {}
    func manda(_ rota: String, _ corpo: [String: Any], _ metodo: String = "POST") async { do { _ = try await pede(rota, metodo, corpo, como: Nada.self) } catch { avisa(error.localizedDescription) } }
    /// O que foi visto por último, para abrir sem internet.
    func antes<T: Decodable>(_ rota: String, _ t: T.Type) -> T? { (try? Data(contentsOf: guardado(rota))).flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
    private func guardado(_ rota: String) -> URL { FileManager.default.temporaryDirectory.appendingPathComponent("v" + rota.replacingOccurrences(of: "/", with: "_") + ".json") }
    func entrar(_ email: String, _ senha: String) async throws { struct R: Codable { var chave: String }; let r: R = try await pede("/entrar", "POST", ["email": email, "senha": senha, "app": true, "aparelho": "Aplicativo no iPhone"]); Cofre.gravar(r.chave); chave = r.chave }
    func sair() { Cofre.gravar(nil); chave = nil }
    func avisa(_ t: String) { aviso = t; Task { try? await Task.sleep(for: .seconds(3)); if aviso == t { aviso = nil } } }
    func capa(_ c: String?, pequena: Bool = false) -> URL? { c.flatMap { URL(string: base.absoluteString + "/api/capa/\($0)" + (pequena ? "-p" : "")) } }
}
enum Cofre {
    private static var q: [CFString: Any] { [kSecClass: kSecClassGenericPassword, kSecAttrService: "toada", kSecAttrAccount: "sessao"] }
    static func ler() -> String? { var r: AnyObject?; var p = q; p[kSecReturnData] = true; return SecItemCopyMatching(p as CFDictionary, &r) == errSecSuccess ? (r as? Data).flatMap { String(data: $0, encoding: .utf8) } : nil }
    static func gravar(_ v: String?) { SecItemDelete(q as CFDictionary); guard let v else { return }; var p = q; p[kSecValueData] = Data(v.utf8); p[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly; SecItemAdd(p as CFDictionary, nil) }
}

/// Músicas baixadas para ouvir sem internet.
@MainActor final class Baixadas: ObservableObject {
    static let eu = Baixadas()
    @Published private(set) var lista: [Faixa] = []; @Published private(set) var andando: Set<String> = []
    private let pasta: URL
    private init() { pasta = URL.applicationSupportDirectory.appendingPathComponent("musicas"); try? FileManager.default.createDirectory(at: pasta, withIntermediateDirectories: true); var p = pasta; var v = URLResourceValues(); v.isExcludedFromBackup = true; try? p.setResourceValues(v); lista = (try? Data(contentsOf: pasta.appendingPathComponent("lista.json"))).flatMap { try? JSONDecoder().decode([Faixa].self, from: $0) } ?? [] }
    func arquivo(_ id: String) -> URL? { guard lista.contains(where: { $0.id == id }) else { return nil }; return ["m4a", "mp3", "flac", "wav"].map { pasta.appendingPathComponent("\(id).\($0)") }.first { FileManager.default.fileExists(atPath: $0.path) } }
    func tem(_ id: String) -> Bool { lista.contains { $0.id == id } }
    var bytes: Int { ((try? FileManager.default.contentsOfDirectory(at: pasta, includingPropertiesForKeys: [.fileSizeKey])) ?? []).reduce(0) { $0 + ((try? $1.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0) } }
    func baixar(_ fs: [Faixa]) { let l = fs.filter { $0.toca && !$0.episodio && !tem($0.id) && !andando.contains($0.id) }; l.forEach { andando.insert($0.id) }; Task { for f in l { do { let u = try await Tocador.endereco(f); let (t, r) = try await URLSession.shared.download(from: u); guard (r as? HTTPURLResponse)?.statusCode == 200 else { throw Falha(texto: "") }; let ext = r.mimeType == "audio/mpeg" ? "mp3" : r.mimeType == "audio/flac" ? "flac" : r.mimeType == "audio/wav" ? "wav" : "m4a"; let d = pasta.appendingPathComponent("\(f.id).\(ext)"); try? FileManager.default.removeItem(at: d); try FileManager.default.moveItem(at: t, to: d); lista.append(f); gravar() } catch { Servidor.eu.avisa("Não deu para baixar \(f.titulo).") }; andando.remove(f.id) } } }
    func apagar(_ id: String) { if let a = arquivo(id) { try? FileManager.default.removeItem(at: a) }; lista.removeAll { $0.id == id }; gravar() }
    private func gravar() { try? JSONEncoder().encode(lista).write(to: pasta.appendingPathComponent("lista.json")) }
}
