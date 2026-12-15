// Hela Skogsystem i iPhone-appen (Martin 2026-12-08: "detta ska ju vara i den appen vi bygger redan").
// Appen visar den vanliga webbappen. Allt som byggs i Skogsystem syns här direkt, utan Apple — bara hemkomsten är egen kod.
//
// Koppling utan kod: när föraren är inloggad i Skogsystem hämtar sidan själv en kopplingskod (/api/hemkomst/kod, med
// inloggningens kaka) och lämnar den till appen, som kopplar telefonen och klockan. Ingen behöver skriva sex siffror.
import SwiftUI
import WebKit

struct WebbVy: UIViewRepresentable {
    /// Ska sidan ta fram en kopplingskod åt appen? Bara tills telefonen är kopplad.
    let behoverKoppling: Bool
    let kod: (String) -> Void

    func makeCoordinator() -> Samordnare { Samordnare(kod: kod) }

    func makeUIView(context: Context) -> WKWebView {
        let konfig = WKWebViewConfiguration()
        // Samma kakor som förra gången: inloggningen sitter kvar mellan starter.
        konfig.websiteDataStore = .default()
        konfig.allowsInlineMediaPlayback = true
        konfig.userContentController.add(context.coordinator, name: Samordnare.kanal)
        let vy = WKWebView(frame: .zero, configuration: konfig)
        vy.navigationDelegate = context.coordinator
        vy.uiDelegate = context.coordinator
        vy.allowsBackForwardNavigationGestures = true
        vy.isOpaque = false
        vy.backgroundColor = .black
        vy.scrollView.backgroundColor = .black
        // Dra ner = ladda om, som i Safari.
        let r = UIRefreshControl()
        r.addTarget(context.coordinator, action: #selector(Samordnare.laddaOm(_:)), for: .valueChanged)
        vy.scrollView.refreshControl = r
        context.coordinator.vy = vy
        vy.load(URLRequest(url: Api.bas))
        return vy
    }

    func updateUIView(_ vy: WKWebView, context: Context) {
        context.coordinator.behoverKoppling = behoverKoppling
    }

    final class Samordnare: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        static let kanal = "skogsystem"
        let kod: (String) -> Void
        var behoverKoppling = true
        weak var vy: WKWebView?
        private var senastForsok = Date.distantPast

        init(kod: @escaping (String) -> Void) { self.kod = kod }

        @objc func laddaOm(_ r: UIRefreshControl) {
            vy?.reload()
            r.endRefreshing()
        }

        func webView(_ vy: WKWebView, didFinish navigation: WKNavigation!) {
            hamtaKod(vy)
        }

        /// Inloggad? Då ger servern en kod (annars 401 och inget händer). Högst en gång i minuten.
        private func hamtaKod(_ vy: WKWebView) {
            guard behoverKoppling, Date.now.timeIntervalSince(senastForsok) > 60 else { return }
            senastForsok = .now
            let js = """
            fetch('/api/hemkomst/kod', { method: 'POST', credentials: 'include' })
              .then(r => r.ok ? r.json() : null)
              .then(j => { if (j && j.ok && j.kod) window.webkit.messageHandlers.\(Self.kanal).postMessage({ kod: j.kod }); })
              .catch(() => {});
            """
            vy.evaluateJavaScript(js, completionHandler: nil)
        }

        func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
            guard let d = m.body as? [String: Any], let k = d["kod"] as? String, k.count == 6 else { return }
            behoverKoppling = false
            kod(k)
        }

        /// Ring (112, förare), sms, kartor och andra sajter öppnas utanför appen. Skogsystem stannar i appen.
        func webView(_ vy: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = a.request.url else { return decisionHandler(.allow) }
            let egen = url.host == Api.bas.host || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data"
            if egen { return decisionHandler(.allow) }
            if a.navigationType == .linkActivated || ["tel", "sms", "mailto", "maps"].contains(url.scheme ?? "") {
                UIApplication.shared.open(url)
                return decisionHandler(.cancel)
            }
            // Inbäddat innehåll från andra sajter (kartplattor, inloggning) laddas som vanligt.
            decisionHandler(.allow)
        }

        /// Länkar med target=_blank: öppna utanför appen i stället för att inget händer.
        func webView(_ vy: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
            if let url = a.request.url { UIApplication.shared.open(url) }
            return nil
        }

        /// Sidans egna frågor (confirm/alert) som riktiga iOS-dialoger, så att knappar som "Radera?" fungerar.
        func webView(_ vy: WKWebView, runJavaScriptConfirmPanelWithMessage text: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            let a = UIAlertController(title: nil, message: text, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "Avbryt", style: .cancel) { _ in completionHandler(false) })
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
            vy.window?.rootViewController?.present(a, animated: true)
        }

        func webView(_ vy: WKWebView, runJavaScriptAlertPanelWithMessage text: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) {
            let a = UIAlertController(title: nil, message: text, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
            vy.window?.rootViewController?.present(a, animated: true)
        }
    }
}
