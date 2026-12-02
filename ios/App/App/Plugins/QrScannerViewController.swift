import AVFoundation
import UIKit

/// Tam ekran QR tarayıcı: kamera görüntüsü, ortada çerçeve, altta Vazgeç. İlk okunan QR içeriğiyle kapanır.
final class QrScannerViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    /// Ekranın metinleri, uygulamanın o anki dilinde; ipucu ne okutulacağını söyler (ekrana göre değişir).
    struct Texts {
        let title: String
        let hint: String
        let cancel: String
    }

    var onFinish: ((String?) -> Void)?
    private let texts: Texts

    init(texts: Texts) {
        self.texts = texts
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) kullanılmaz")
    }

    private let session = AVCaptureSession()
    private let sessionQueue = DispatchQueue(label: "com.codeyzer.pass.qr")
    private let preview = AVCaptureVideoPreviewLayer()
    private let dimming = CAShapeLayer()
    private let frameView = UIView()
    private var finished = false

    private static let ground = UIColor(red: 0x0E / 255, green: 0x10 / 255, blue: 0x13 / 255, alpha: 1)
    private static let accent = UIColor(red: 0x5E / 255, green: 0xEA / 255, blue: 0xD4 / 255, alpha: 1)
    private static let muted = UIColor(red: 0xA2 / 255, green: 0xA9 / 255, blue: 0xB4 / 255, alpha: 1)

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .portrait }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.ground
        preview.session = session
        preview.videoGravity = .resizeAspectFill
        view.layer.addSublayer(preview)
        dimming.fillRule = .evenOdd
        dimming.fillColor = UIColor.black.withAlphaComponent(0.55).cgColor
        view.layer.addSublayer(dimming)
        buildOverlay()
        sessionQueue.async { self.configureSession() }
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        sessionQueue.async { if !self.session.isRunning { self.session.startRunning() } }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        sessionQueue.async { if self.session.isRunning { self.session.stopRunning() } }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview.frame = view.bounds
        dimming.frame = view.bounds
        let hole = UIBezierPath(roundedRect: frameView.frame, cornerRadius: 24)
        let path = UIBezierPath(rect: view.bounds)
        path.append(hole)
        dimming.path = path.cgPath
    }

    /// Arayüz taramayı iptal ederse (ör. ekrandan çıkıldı) pencere kapanır.
    func cancelScan() {
        finish(nil)
    }

    private func configureSession() {
        session.beginConfiguration()
        defer { session.commitConfiguration() }
        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input) else { return }
        session.addInput(input)
        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else { return }
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        output.metadataObjectTypes = output.availableMetadataObjectTypes.contains(.qr) ? [.qr] : []
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        let code = objects.lazy.compactMap { $0 as? AVMetadataMachineReadableCodeObject }.first { $0.type == .qr }?.stringValue
        guard let code, !code.isEmpty else { return }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        finish(code)
    }

    @objc private func cancelTapped() {
        finish(nil)
    }

    private func finish(_ value: String?) {
        guard !finished else { return }
        finished = true
        sessionQueue.async { self.session.stopRunning() }
        dismiss(animated: true) { self.onFinish?(value) }
    }

    private func buildOverlay() {
        frameView.translatesAutoresizingMaskIntoConstraints = false
        frameView.layer.cornerRadius = 24
        frameView.layer.borderWidth = 3
        frameView.layer.borderColor = Self.accent.cgColor
        frameView.isUserInteractionEnabled = false
        view.addSubview(frameView)

        let title = UILabel()
        title.text = texts.title
        title.font = .systemFont(ofSize: 24, weight: .heavy)
        title.textColor = .white
        title.textAlignment = .center

        let hint = UILabel()
        hint.text = texts.hint
        hint.isHidden = texts.hint.isEmpty
        hint.font = .systemFont(ofSize: 15, weight: .medium)
        hint.textColor = Self.muted
        hint.textAlignment = .center
        hint.numberOfLines = 0

        let header = UIStackView(arrangedSubviews: [title, hint])
        header.axis = .vertical
        header.spacing = 8
        header.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(header)

        var configuration = UIButton.Configuration.filled()
        configuration.title = texts.cancel
        configuration.baseBackgroundColor = UIColor.white.withAlphaComponent(0.14)
        configuration.baseForegroundColor = .white
        configuration.cornerStyle = .large
        configuration.contentInsets = NSDirectionalEdgeInsets(top: 15, leading: 24, bottom: 15, trailing: 24)
        let cancel = UIButton(configuration: configuration)
        cancel.addTarget(self, action: #selector(cancelTapped), for: .touchUpInside)
        cancel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(cancel)

        let guide = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            frameView.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            frameView.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            frameView.widthAnchor.constraint(equalTo: view.widthAnchor, multiplier: 0.72),
            frameView.heightAnchor.constraint(equalTo: frameView.widthAnchor),
            header.leadingAnchor.constraint(equalTo: guide.leadingAnchor, constant: 28),
            header.trailingAnchor.constraint(equalTo: guide.trailingAnchor, constant: -28),
            header.bottomAnchor.constraint(equalTo: frameView.topAnchor, constant: -32),
            cancel.leadingAnchor.constraint(equalTo: guide.leadingAnchor, constant: 20),
            cancel.trailingAnchor.constraint(equalTo: guide.trailingAnchor, constant: -20),
            cancel.bottomAnchor.constraint(equalTo: guide.bottomAnchor, constant: -16),
        ])
    }
}
