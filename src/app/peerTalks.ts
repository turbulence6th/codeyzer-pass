/**
 * Bu cihazın yerel ağda eşlerle başlattığı konuşmalar (SyncCoordinator.syncWith) ve kartın "Eşitleniyor…"su
 * (POSTA_VE_BULUT.md 3.8 › Kart). Konuşma başlar başlamaz aynı eşle ikinci bir konuşma açılmaz (running); eşitleniyor ancak
 * eş bu konuşmada ilk kez özetleri farklı bir cevap verince görünür (SyncCoordinator.heard), konuşma bitene kadar (talking). Önceden konuşmanın başlaması yetiyordu: ekranı
 * kapanan tabletin her yeniden denemesi, bağlantı hiç kurulmadan kartı "Değişiklikler yolda" → "Eşitleniyor…" → "Değişiklikler
 * yolda" yapıyordu (cihazlarda görüldü, 27 Aralık 2026). Ağ bilmeyen düz sınıf: dönen değer arayüzün yenilenmesi gerekip
 * gerekmediğini söyler.
 */
export class PeerTalks {
  private readonly runningPeers = new Set<string>();
  private readonly talkingPeers = new Set<string>();

  /** Konuşma başlar; aynı eşle konuşma sürüyorsa başlamaz (false). */
  start(peerId: string): boolean {
    if (this.runningPeers.has(peerId)) return false;
    this.runningPeers.add(peerId);
    return true;
  }

  running(peerId: string): boolean {
    return this.runningPeers.has(peerId);
  }

  /** Eş cevap verdi. Süren konuşmanın ilk cevabıysa eşitleniyor görünür: true, arayüz yenilenir. */
  heard(peerId: string): boolean {
    if (!this.runningPeers.has(peerId) || this.talkingPeers.has(peerId)) return false;
    this.talkingPeers.add(peerId);
    return true;
  }

  talking(peerId: string): boolean {
    return this.talkingPeers.has(peerId);
  }

  /** Konuşma bitti. Eşitleniyor görünüyorduysa true: arayüz yenilenir; cevap hiç gelmediyse kart değişmemişti. */
  end(peerId: string): boolean {
    this.runningPeers.delete(peerId);
    return this.talkingPeers.delete(peerId);
  }
}
