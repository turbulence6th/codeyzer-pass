/**
 * Pencerenin oturumu: pencere açılınca ve kapanınca yeniden başlar (restart). Bekleyen iş (dosyadan plan çıkarmak gibi)
 * başlarken token alır, sonucu gelince current ile bakar: oturum değiştiyse sonucu bırakır. Kapanan pencerenin durumuna
 * gizli veri (tarayıcının parola dosyası) yazılmaz: temizleyen etki pencere kaybolunca çalışır (dialogPhase.ts), sonra
 * gelen sonuç kimsenin göremediği durumda kalırdı.
 */
export class DialogSession {
  private generation = 0;

  restart(): void {
    this.generation++;
  }

  token(): number {
    return this.generation;
  }

  current(token: number): boolean {
    return token === this.generation;
  }
}
