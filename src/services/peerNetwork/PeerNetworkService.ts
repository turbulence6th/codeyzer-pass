import type { DiscoveryAdvertisement, PostFrame, SealedEnvelope } from '../../core';

/** Ağda bulunan bir Codeyzer ilanı. Kimlik zarf katmanında doğrulanır; adres sadece ipucudur. */
export interface PeerEndpoint {
  /** Platformun bağlantı için kullandığı adres (ör. "192.168.1.20:47321"); uygulama katmanı yorumlamaz. */
  address: string;
  txt: Record<string, string>;
}

/** Taşınan mesaj: eşitleme zarfı ya da posta çerçevesi. Bu katman ikisini de yorumlamadan taşır. */
export type PeerMessage = SealedEnvelope | PostFrame;

/** Gelen mesajı işler; karşı tarafa dönülecek cevabı veya cevap yoksa null döner. */
export type EnvelopeHandler = (message: PeerMessage) => Promise<PeerMessage | null>;

/**
 * Yerel ağ izni (macOS 15+, iOS): sistem bunu sorgulatmaz, taramanın sonucundan öğrenilir. Tarama başlamadıysa ya da
 * platformda böyle bir izin yoksa 'unknown'. Sistem izni ilk kez sorarken de soru açık kaldıkça 'denied' görünür.
 */
export type LocalNetworkAccess = 'granted' | 'denied' | 'unknown';

/**
 * Cihazlar arası iletişim: mDNS/Bonjour ilanı ve taraması, uç noktalar arasında zarf alışverişi.
 * Taşınan her şey çekirdekte mühürlenmiş zarf ya da şifreli posta çerçevesidir; bu katman içeriği göremez ve güven
 * kararı vermez.
 */
export interface PeerNetworkService {
  isSupported(): boolean;
  /** Gelen bağlantıları dinlemeye ve verilen ilanla (örnek adı + TXT kaydı) duyurmaya başlar. */
  serve(advertisement: DiscoveryAdvertisement, handler: EnvelopeHandler): Promise<void>;
  /** İlanı günceller (keşif dönemi değişince veya eşleştirme etiketi eklenince). */
  updateAdvertisement(advertisement: DiscoveryAdvertisement): Promise<void>;
  /** İlanı ve dinlemeyi durdurur. */
  stop(): Promise<void>;
  /**
   * Ağdaki ilanları tarar; dönen fonksiyon taramayı durdurur. Bu cihazın kendi ilanı bildirilmez:
   * keşif etiketleri iki yönde aynıdır, kendi ilanını gören cihaz kendini eşi sanır. İlanı geri çekilen uç noktanın
   * adresi onLost ile bildirilir (ör. iPhone uygulaması arka plana geçti); ağdan habersiz çıkan cihazın (Wi-Fi kapandı)
   * ilanı bildirilmeden düşer, ona bağlanma denemesi kısa sürede başarısız olur.
   */
  browse(onFound: (endpoint: PeerEndpoint) => void, onLost?: (address: string) => void): Promise<() => void>;
  /** Uç noktaya mesaj gönderir ve karşı tarafın cevabını bekler. */
  exchange(endpoint: PeerEndpoint, message: PeerMessage): Promise<PeerMessage | null>;
  localNetworkAccess(): Promise<LocalNetworkAccess>;
  /** İzin durumu öğrenildi ya da değişti; dönen fonksiyon dinlemeyi bırakır. */
  onLocalNetworkAccess(handler: (access: LocalNetworkAccess) => void): () => void;
  /**
   * İzin yoksa tarama hemen yeniden denenir (kullanıcı ayarlardan döndü). Ağ katmanı izin yokken taramayı kendisi de
   * aralıklarla yeniler: izin açılınca uygulama yeniden başlatılmadan eşleri bulur.
   */
  recheckLocalNetwork(): Promise<void>;
}
