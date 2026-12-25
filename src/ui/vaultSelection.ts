/**
 * Geniş düzende (masaüstü, tablet) kasaya gelince seçilecek kayıt; değişmeyecekse undefined. Adreste geçerli kayıt varsa
 * dokunulmaz. Yoksa (kenar çubuğundan Kasa'ya dönüş) hatırlanan kayıt, o da silindiyse ya da listede (arama, filtre)
 * görünmüyorsa listenin ilki. Kullanıcı başka sekmeden dönünce ilk kayda geçildiğini gördü (25 Aralık 2026).
 * Adresteki kayıt silindiyse hatırlanan da odur: listenin ilkine geçilir.
 */
export function selectionToRestore(
  routeId: string | undefined,
  remembered: string | undefined,
  records: readonly { id: string }[],
  items: readonly { id: string }[],
): string | undefined {
  if (routeId && records.some((record) => record.id === routeId)) return undefined;
  if (!routeId && remembered && items.some((record) => record.id === remembered)) return remembered;
  return items[0]?.id;
}

/**
 * Seçili kayıt görünür alana kaydırılsın mı. Bölüme dönüşte liste bırakılan kaydırma konumunda açılır, seçili kayıt ekranda
 * olmasa da (Mail, Finder, 1Password ve Bitwarden'ın masaüstü uygulamaları gibi): kullanıcının seçmeden kaydırması "orada
 * bakıyordum" demektir; önceden liste seçili kayda atlıyordu (kullanıcı, 25 Aralık 2026). Seçim değişince (klavye, arama,
 * yeni kayıt) kaydırılır. restoreFor: konumu geri yüklenen listenin hatırlanan seçimi; skipped: o seçim için bir kez atlandı.
 */
export function revealSelection(id: string, restoreFor: string | undefined, skipped: boolean): boolean {
  return skipped || id !== restoreFor;
}
