import type { DeviceView } from './VaultApp';

/**
 * Yeni cihazın duyurusu (POSTA_VE_BULUT.md 3.8 › Yeni cihazın duyurusu; 25 Aralık 2026 olayı, kullanıcının isteği). Diğer
 * cihazlar yeni bir cihazı yalnız onu ekleyenden öğrenir: ekleyen imzalı eklemeyi onlara iletir, keşif de yalnız birbirini
 * tanıyan cihazlar arasında çalışır. Ekleyen eklemeyi kimseye iletemeden kasasını silerse yeni cihaz diğerleriyle hiç
 * eşitlenemez. Bunlar yalnız bu cihazın bildiklerinden (giden kutusu, eşitleme bilgisi, cihaz listesi) kurulan görünümlerdir:
 * protokol, keşif ve biçimler değişmedi (gizlilik için bilerek; BEKLEYEN_ISLER.md). Normal kullanımda hiçbiri çıkmaz.
 * Cihazlar kimlikleriyle eşleşir, adlar yalnız gösterilir.
 */
export type IntroductionDevice = Pick<
  DeviceView,
  'info' | 'isSelf' | 'pendingAdds' | 'addedBy' | 'addedAt' | 'lastSyncAt' | 'through' | 'nearby' | 'seq' | 'transitive' | 'introduced'
>;

/**
 * Yeni cihazdaki duyuru göstergeleri ("Seni henüz tanımıyor", takılma) katılmadan sonra bu kadar gün içinde çıkar: güvenlik
 * ağı (eşitleme bilgisi silinmiş ya da önceki sürümden gelmiş olabilir; aylardır kasada olan cihaz "Yeniden bağlan" görüp
 * kasasını silmesin).
 */
export const JOINED_HINT_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

/**
 * Ekleyende: bu cihazın eklediği, eklemesi diğer cihazların (bu cihaz ve yeni cihaz dışındakiler) hiçbirine henüz ulaşmamış
 * cihazlar. Biri bile aldıysa o, değişikliği diğerlerine aktarır: uyarı yok. Eşin gelen ya da bulut kutusuna bırakılan
 * ekleme de yolda sayılmaz (pendingAdds'te yok): bu cihaz silinse de ulaşır. Kasada başka cihaz yoksa duyurulacak kimse yok.
 */
export function unannouncedDevices(devices: readonly IntroductionDevice[]): Array<{ deviceId: string; name: string }> {
  const peers = devices.filter((device) => !device.isSelf);
  const pending = new Set(peers.flatMap((device) => device.pendingAdds ?? []));
  return peers
    .filter((device) => pending.has(device.info.deviceId))
    .filter((device) => {
      const others = peers.filter((other) => other.info.deviceId !== device.info.deviceId);
      return others.length > 0 && others.every((other) => other.pendingAdds?.includes(device.info.deviceId));
    })
    .map((device) => ({ deviceId: device.info.deviceId, name: device.info.name }));
}

/** Ekleyende, bir eşin kartı: o eşin henüz tanımadığı, hiçbir cihaza duyurulmamış yeni cihazların adları. */
export function awaitingIntroduction(peer: IntroductionDevice, devices: readonly IntroductionDevice[]): string[] {
  if (peer.isSelf || !peer.pendingAdds?.length) return [];
  return unannouncedDevices(devices)
    .filter((device) => peer.pendingAdds?.includes(device.deviceId))
    .map((device) => device.name);
}

/**
 * Eş bu cihazı zaten tanıyor mu (2. aşama, 25 Aralık 2026; önceki üç ayrı kuralın yerine tek kural). Tanır: aynı ağda
 * görüldüyse (keşif yalnız birbirini tanıyan cihazlar arasında çalışır), ondan doğrudan haber varsa (son eşitleme, through,
 * sıra) ya da bu cihazın bir halini taşıdığı biliniyorsa (doğrudan ya da geçişli sıra, seen.ts: başka bir cihaz söyledi).
 * Sıra yalnız katıldıktan sonra ölçülür (yeni cihaz eşleşme bitmeden bir şey yazmaz, 3.5; halkadaki her hal kendi eklenmesini
 * içerir): sırası olan eş bu cihazın eklenmesini taşır. Geçişli bilgi yazmayan önceki sürümlü kasa için knowsSelf de kalır.
 */
export function knowsMe(peer: IntroductionDevice, self: IntroductionDevice): boolean {
  return (
    peer.nearby ||
    peer.lastSyncAt !== undefined ||
    peer.through !== undefined ||
    peer.seq !== undefined ||
    peer.transitive !== undefined ||
    knowsSelf(peer, self)
  );
}

/**
 * Eş bu cihazı eklenmesinden biliyor mu: bu cihazdan sonra bu cihazın ya da onu ekleyenin eklediği eş kasayı ekleyeninden bu
 * cihazla birlikte aldı (eşleşmede cihaz listesi de gelir), eşitlenmemiş olsa da tanır ve diğerlerine aktarır. Başka bir
 * cihazın eklediği eş için bilinmez (o cihaz bu cihazı henüz öğrenmemiş olabilir); kasayı kuran eş ve önce eklenen eş tanımaz.
 */
function knowsSelf(peer: IntroductionDevice, self: IntroductionDevice): boolean {
  const by = peer.addedBy?.deviceId;
  return (
    by !== undefined &&
    (by === self.info.deviceId || by === self.addedBy?.deviceId) &&
    peer.addedAt !== undefined &&
    self.addedAt !== undefined &&
    peer.addedAt >= self.addedAt
  );
}

/** Yeni cihaz mı ve katılması JOINED_HINT_DAYS günden yeni mi; öyleyse ekleyeni. */
function recentAdder(self: IntroductionDevice | undefined, now: number): { deviceId: string; name: string } | undefined {
  const adder = self?.addedBy;
  if (!self || !adder || adder.deviceId === self.info.deviceId) return undefined;
  if (self.addedAt === undefined || now - self.addedAt >= JOINED_HINT_DAYS * DAY) return undefined;
  return adder;
}

/**
 * Takılan yeni cihaz: ekleyen listeden çıktı (kasasını sildi ya da çıkarıldı) ve kalanların hiçbiri bu cihazı tanımıyor
 * (knowsMe): bu cihazı onlara tanıtacak kimse kalmadı, yeniden bağlanmak gerekir (adlar sıralı). Ekleyen ayrılırken kalan bir
 * eşin bu cihazı taşıdığını ayrılış mektubunda söylediyse (geçişli bilgi) ya da bu cihazı ekleyen mektubun bir eşin gelen ya da
 * bulut kutusunda beklediğini söylediyse (introduced: eş uyanınca tanıyacak; 27 Aralık 2026) takılma yok. Yalnız katılmadan sonra JOINED_HINT_DAYS
 * gün içinde; kasayı kuran cihazda ve kasada başka cihaz kalmadıysa yok. Ekleyen hâlâ listedeyken bir şey söylenmez: hangi eşin
 * bu cihazı henüz tanımadığını o eşin kartı söyler ("Kasaya katıldın" şeridi bu yüzden 25 Aralık 2026'da kaldırıldı).
 */
export function strandedStatus(devices: readonly IntroductionDevice[], now: number): { adder: string; devices: string[] } | undefined {
  const self = devices.find((device) => device.isSelf);
  const adder = recentAdder(self, now);
  if (!self || !adder) return undefined;
  if (devices.some((device) => !device.isSelf && device.info.deviceId === adder.deviceId)) return undefined;
  const others = devices.filter((device) => !device.isSelf);
  if (others.length === 0 || others.some((device) => knowsMe(device, self) || device.introduced)) return undefined;
  return { adder: adder.name, devices: others.map((device) => device.info.name).sort((a, b) => a.localeCompare(b, 'tr')) };
}

/**
 * Bir eşin durumu için duyuru bilgisi (kart, pencere ve kenar çubuğu aynısını kullanır: PeerStatus.peerStatusFor; 25 Aralık
 * 2026: kenar çubuğu bunu almıyor, "Gidecek değişiklik var" diyordu).
 * introducing: ekleyende, bu eşin tanımadığı ve hiçbir cihaza duyurulmamış yeni cihazların adları (awaitingIntroduction).
 * stranger: takılan yeni cihazda (strandedStatus) kalan eşler bu cihazı tanımıyor; kasadan çıkarılmış cihazda yok.
 * learnsFrom: yeni cihazda, katılmadan sonra JOINED_HINT_DAYS gün içinde, ekleyen hâlâ listedeyken: bu eş (ekleyen değil)
 * bu cihazı tanımıyor (knowsMe), onu ekleyenden öğrenecek; değeri ekleyenin adı.
 * Bekleyen gönderimler ancak o zaman gider (kullanıcı, 25 Aralık 2026: Casper'ın eklediği Redmi'de kilitli Samsung "Gidecek
 * değişiklik var" diyordu).
 */
export interface PeerIntroduction {
  introducing: string[];
  stranger: boolean;
  learnsFrom?: string;
}

export function peerIntroduction(peer: IntroductionDevice, devices: readonly IntroductionDevice[], now: number, selfRemoved: boolean): PeerIntroduction {
  if (peer.isSelf) return { introducing: [], stranger: false };
  const introducing = awaitingIntroduction(peer, devices);
  const stranger = !selfRemoved && strandedStatus(devices, now) !== undefined;
  const self = devices.find((device) => device.isSelf);
  const adder = recentAdder(self, now);
  const learns =
    !selfRemoved &&
    !stranger &&
    self !== undefined &&
    adder !== undefined &&
    adder.deviceId !== peer.info.deviceId &&
    devices.some((device) => !device.isSelf && device.info.deviceId === adder.deviceId) &&
    !knowsMe(peer, self);
  return { introducing, stranger, ...(learns && { learnsFrom: adder.name }) };
}
