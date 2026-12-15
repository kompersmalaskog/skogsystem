// Klockans token från Skogsystem sparas i nyckelringen, aldrig i UserDefaults.
import Foundation
import Security

enum Nyckelring {
    private static let tjanst = "se.kompersmalaskog.skogsystem"
    private static let konto = "token"

    private static var bas: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: tjanst, kSecAttrAccount as String: konto]
    }

    static func las() -> String? {
        var q = bas
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var ut: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &ut) == errSecSuccess, let d = ut as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    static func spara(_ token: String) {
        taBort()
        var q = bas
        q[kSecValueData as String] = Data(token.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(q as CFDictionary, nil)
    }

    static func taBort() {
        SecItemDelete(bas as CFDictionary)
    }
}
