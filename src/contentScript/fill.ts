import type { LoginFields } from './fields';
import { markFilled } from './filled';

// Değer tarayıcının yerleşik atayıcısıyla yazılır. React kutuya kendi atayıcısını koyar ve sayfanın dünyasında
// kutunun özelliğiyle yazılan değeri değişiklik saymaz (form dolu görünür, gönderilen değer boş kalır). İçerik
// betiğinin ayrı dünyası React'in atayıcısını görmediği için orada sorun yok; yerleşik atayıcı iki dünyada da doğru.
const nativeValueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

// Açılır pencere açıkken odak onda, sayfada değil: tarayıcı focus ve blur olaylarını göndermez. Odaklanınca
// davranan siteler için (odaklanınca parola kutusuna dönen metin kutusu, yüzen etiketler, ayrılınca doğrulama)
// olaylar elle gönderilir. Sayfanın odağı varsa tarayıcının kendi olayları yeter.
function focusLikeUser(input: HTMLInputElement): void {
  const pageHasFocus = input.ownerDocument.hasFocus();
  input.focus({ preventScroll: true });
  if (pageHasFocus) return;
  input.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
  input.dispatchEvent(new FocusEvent('focus', { composed: true }));
}

function blurLikeUser(input: HTMLInputElement): void {
  if (input.ownerDocument.hasFocus()) return;
  input.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  input.dispatchEvent(new FocusEvent('blur', { composed: true }));
}

/**
 * Sayfanın odağa verdiği tepki için bekleme. Kullanıcı kutuya tıkladıktan sonra yazar; siteler odaklanınca yaptıklarını
 * (salt okunurluğu kaldırmak, kutuyu boşaltmak, parola kutusuna çevirmek) çoğu zaman bir zamanlayıcıyla, o arada yapar.
 * Findeks parola kutusunu odaklanınca 1 ms sonra boşaltıyor: hemen yazılan parola siliniyordu.
 */
const AFTER_FOCUS_MS = 50;

/**
 * Değeri yazar: tuş, input ve change olayları. Değer HTML niteliğine yazılmaz; yazılsaydı sayfanın her betiği ve CSS
 * seçicileri parolayı okuyabilirdi. keyup bazı eski siteler için gerekir: e-Devlet görünür sahte kutudaki değeri gizli
 * asıl kutuya keyup'ta kopyalar. Gizli kutuya bununla doğrudan yazılır, odaklanılmaz.
 */
function writeValue(input: HTMLInputElement, value: string): void {
  input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, composed: true }));
  if (nativeValueSetter) nativeValueSetter.call(input, value);
  else input.value = value;
  markFilled(input);
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: value }));
  input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, composed: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Kutuya kullanıcı yazmış gibi yazar: odaklanır, sayfanın odağa tepkisini bekler, sonra yazar. Odaklanınca da salt
 * okunur kalan (ya da bu arada sayfadan çıkan) kutuya yazılmaz: false.
 */
async function typeValue(input: HTMLInputElement, value: string): Promise<boolean> {
  focusLikeUser(input);
  await new Promise((resolve) => setTimeout(resolve, AFTER_FOCUS_MS));
  if (!input.isConnected || input.readOnly || input.disabled) return false;
  writeValue(input, value);
  return true;
}

/** Sürmekte olan doldurmalar: bu arada kutudan kutuya geçen odak eklentinin kendisinden gelir. */
let filling = 0;

/**
 * Eklenti şu an sayfaya yazıyor mu. Alan içi simge bu sırada gelen odaklarda hesap özetini sormaz: hesap zaten
 * seçildi, masaüstüne giden istek boşa olurdu (inceleme bulgusu C11). Sayfanın odağı varken tarayıcının bu odaklar için
 * gönderdiği olaylar da gerçek (isTrusted) sayılır: ayırt etmenin yolu budur.
 */
export const fillInProgress = (): boolean => filling > 0;

async function whileFilling<T>(work: () => Promise<T>): Promise<T> {
  filling++;
  try {
    return await work();
  } finally {
    filling--;
  }
}

/**
 * Giriş alanlarını doldurur; hiçbir alan yazılmadıysa false. Odak en son parola alanında kalır (Enter ile girilir).
 * Formun gönderdiği gizli parola kutuları görünür kutu yazılınca doldurulur.
 */
export async function fillLogin(
  fields: LoginFields,
  username: string,
  password: string,
  options: { keepUsername?: boolean } = {},
): Promise<boolean> {
  return whileFilling(async () => {
    let filled = false;
    // Çok adımlı girişin ikinci adımında kullanıcı adı kutusu doluysa dokunulmaz (ilk adımda yazılan ya da düzeltilen)
    if (fields.username && username && !(options.keepUsername && fields.username.value)) {
      filled = await typeValue(fields.username, username);
      if (fields.password) blurLikeUser(fields.username);
    }
    if (fields.password && password && (await typeValue(fields.password, password))) {
      for (const hidden of fields.hiddenPasswords) writeValue(hidden, password);
      filled = true;
    }
    return filled;
  });
}

/**
 * Doğrulama kodunu yazar: tek kutuya bütünü, her hanesi ayrı kutuya birer hane. Kutu sayısı kodun hane sayısını
 * tutmuyorsa yazılmaz (yanlış kod gönderilmesin).
 */
export async function fillOneTimeCode(inputs: HTMLInputElement[], code: string): Promise<boolean> {
  if (inputs.length === 1) return whileFilling(() => typeValue(inputs[0], code));
  if (inputs.length !== code.length) return false;
  return whileFilling(async () => {
    for (const [index, input] of inputs.entries()) {
      if (!(await typeValue(input, code[index]))) return false;
    }
    return true;
  });
}
