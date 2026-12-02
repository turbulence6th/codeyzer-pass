import type { DeviceView } from '../app/VaultApp';
import { t } from '../i18n/locale';
import { platformLabel } from './format';

type Device = Pick<DeviceView, 'info' | 'isSelf' | 'dependents'>;

export interface RemoveDeviceNotice {
  title: string;
  message: string;
  /** Yalnız çıkarılan cihaz üzerinden tanınan, listedeki cihazlar: seçilenler onunla birlikte çıkarılır. */
  dependents: Array<{ deviceId: string; name: string; detail: string }>;
  /** Böyle cihaz varsa: listede kalacakları ve hangilerinin seçileceği. */
  note?: string;
  /** Onay düğmesi, seçilen cihaz sayısına göre. */
  confirmLabel(selected: number): string;
}

/**
 * Cihazı listeden çıkarma onayının içeriği. Çıkarma geriye dönük değildir: çıkarılan cihazın kasaya eklediği cihazlar
 * (ele geçirilen telefonla eklenen yabancı cihaz da) listede kalır ve yeni parolaları almaya devam eder. Bu yüzden yalnız
 * onun üzerinden tanınan cihazlar gösterilir; kullanıcı tanımadıklarını ya da onunla birlikte kaybolanları seçip
 * birlikte çıkarır (inceleme bulgusu G3). Varsayılan seçim yoktur: aynı kişinin tableti de telefon üzerinden katılmış
 * olabilir. Ad ve tür cihazın kendi beyanıdır; tanıdık bir adla görünen fazladan cihaz da şüphelidir.
 */
export function removeDeviceNotice(device: Device, devices: readonly Device[]): RemoveDeviceNotice {
  const { name } = device.info;
  const dependents = device.dependents.flatMap((deviceId) => {
    const dependent = devices.find((candidate) => candidate.info.deviceId === deviceId && !candidate.isSelf);
    return dependent ? [{ deviceId, name: dependent.info.name, detail: platformLabel(dependent.info.platform) }] : [];
  });
  return {
    title: t('{name} çıkarılsın mı?', { name }),
    message: t('Bu cihaza artık yeni parola gitmez ve onunla eşitleme yapılmaz. Gördüğü parolalar onda kalır.'),
    dependents,
    note:
      dependents.length > 0
        ? t(
            'Aşağıdaki cihazları bu cihaz yalnız {name} üzerinden tanıyor: {name} çıkarılınca da listede kalır ve yeni parolaları almaya devam eder. Tanımadığın ya da {name} ile birlikte kaybolan bir cihaz varsa onu da seç.',
            { name },
          )
        : undefined,
    // Seçilenlerle birlikte en az iki cihaz
    confirmLabel: (selected) => (selected > 0 ? t('{count} cihazı çıkar', { count: selected + 1 }) : t('Listeden çıkar')),
  };
}
