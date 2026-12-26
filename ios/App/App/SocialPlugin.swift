import Capacitor
import MessageUI
import Photos
import UIKit

/// Opens Instagram, Facebook Stories or Messages with a workout picture already in place. The web side
/// is src/services/social.js. Stories need a free Meta app ID in Info.plist (MetaAppID). Without one
/// Instagram refuses the picture, so those two aren't offered.
@objc(SocialPlugin)
class SocialPlugin: CAPPlugin, CAPBridgedPlugin, MFMessageComposeViewControllerDelegate {
    let identifier = "SocialPlugin"
    let jsName = "Social"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "targets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "story", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "instagram", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "messages", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "camera", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copy", returnType: CAPPluginReturnPromise)
    ]
    private var metaID: String { return Bundle.main.object(forInfoDictionaryKey: "MetaAppID") as? String ?? "" }
    private var writing: CAPPluginCall?

    private func has(_ scheme: String) -> Bool {
        return URL(string: scheme + "://").map { UIApplication.shared.canOpenURL($0) } ?? false
    }

    @objc func targets(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let id = !self.metaID.isEmpty
            call.resolve(["story": id && self.has("instagram-stories"), "facebook": id && self.has("facebook-stories"), "instagram": self.has("instagram"), "messages": MFMessageComposeViewController.canSendText() && MFMessageComposeViewController.canSendAttachments()])
        }
    }

    private func picture(_ call: CAPPluginCall, _ key: String) -> Data? {
        return call.getString(key).flatMap { Data(base64Encoded: $0) }
    }

    /// to: "instagram" or "facebook". background and sticker are pictures. The sticker can be moved around in the story.
    @objc func story(_ call: CAPPluginCall) {
        let app = call.getString("to") == "facebook" ? "facebook" : "instagram"
        var item: [String: Any] = [:]
        let name = "com.\(app).sharedSticker."
        if let d = picture(call, "background") { item[name + "backgroundImage"] = d }
        if let d = picture(call, "sticker") { item[name + "stickerImage"] = d }
        if app == "facebook" { item[name + "appID"] = metaID }
        guard !metaID.isEmpty, let url = URL(string: "\(app)-stories://share?source_application=\(metaID)") else { call.reject("Not set up", "setup"); return }
        DispatchQueue.main.async {
            UIPasteboard.general.setItems([item], options: [.expirationDate: Date().addingTimeInterval(300)])
            UIApplication.shared.open(url) { $0 ? call.resolve() : call.reject("Couldn't open it", "open") }
        }
    }

    /// Instagram can only pick up a picture that's in Photos, so it's saved there first.
    @objc func instagram(_ call: CAPPluginCall) {
        guard let data = picture(call, "image") else { call.reject("No picture"); return }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else { call.reject("Photos not allowed", "denied"); return }
            var id: String?
            PHPhotoLibrary.shared().performChanges({
                let r = PHAssetCreationRequest.forAsset()
                r.addResource(with: .photo, data: data, options: nil)
                id = r.placeholderForCreatedAsset?.localIdentifier
            }, completionHandler: { ok, _ in
                guard ok, let id, let safe = id.addingPercentEncoding(withAllowedCharacters: .alphanumerics), let url = URL(string: "instagram://library?LocalIdentifier=" + safe) else { call.reject("Couldn't save it", "save"); return }
                DispatchQueue.main.async { UIApplication.shared.open(url) { $0 ? call.resolve() : call.reject("Couldn't open it", "open") } }
            })
        }
    }

    /// The see-through stats, ready to paste for the next 10 minutes. On this phone only.
    private func clip(_ png: Data) {
        UIPasteboard.general.setItems([["public.png": png]], options: [.expirationDate: Date().addingTimeInterval(600), .localOnly: true])
    }
    @objc func copy(_ call: CAPPluginCall) {
        guard let data = picture(call, "sticker") else { call.reject("No picture"); return }
        DispatchQueue.main.async { self.clip(data); call.resolve() }
    }

    /// Saves the stats to Photos, where Instagram's sticker button finds them, and copies them too. Without
    /// permission for Photos they're only copied. The file is added as it is, so it stays see-through.
    @objc func keep(_ call: CAPPluginCall) {
        guard let data = picture(call, "sticker") else { call.reject("No picture"); return }
        DispatchQueue.main.async { self.clip(data) }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else { call.resolve(["saved": false]); return }
            PHPhotoLibrary.shared().performChanges({
                PHAssetCreationRequest.forAsset().addResource(with: .photo, data: data, options: nil)
            }, completionHandler: { ok, _ in call.resolve(["saved": ok]) })
        }
    }

    /// Instagram's story camera. The link isn't documented. If Instagram ever ignores it, it still opens.
    @objc func camera(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIApplication.shared.open(URL(string: "instagram://story-camera")!) { $0 ? call.resolve() : call.reject("Couldn't open it", "open") }
        }
    }

    @objc func messages(_ call: CAPPluginCall) {
        guard let data = picture(call, "image") else { call.reject("No picture"); return }
        DispatchQueue.main.async {
            guard MFMessageComposeViewController.canSendAttachments(), self.writing == nil, let page = self.bridge?.viewController else { call.reject("Not available", "open"); return }
            let m = MFMessageComposeViewController()
            m.messageComposeDelegate = self
            m.addAttachmentData(data, typeIdentifier: "public.jpeg", filename: "ForwardFit.jpg")
            self.writing = call
            page.present(m, animated: true)
        }
    }

    func messageComposeViewController(_ controller: MFMessageComposeViewController, didFinishWith result: MessageComposeResult) {
        controller.dismiss(animated: true)
        if result == .failed { writing?.reject("Couldn't send it", "send") } else { writing?.resolve() }
        writing = nil
    }
}
