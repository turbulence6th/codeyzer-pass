import { findLogin } from '../../contentScript/fields';
import { createPageHandler } from '../../contentScript/messages';
import { isVisible } from '../../contentScript/visibility';

// Tarayıcı testlerinde içerik betiğinin dünyasına yüklenen kod: içerik betiğinin kendi modülleri, gerçek
// görünürlük denetimiyle. Testler __codeyzer üzerinden çağırır.
const PAGE_ID = 'test-sayfasi';
const handle = createPageHandler(PAGE_ID);
const nameOf = (input?: HTMLInputElement) => (input ? input.id || input.name : undefined);

(globalThis as Record<string, unknown>).__codeyzer = {
  fill: (username: string, password: string) => handle({ type: 'FILL_LOGIN_FORM', pageId: PAGE_ID, username, password }),
  fillFromOtherPage: (username: string, password: string) =>
    handle({ type: 'FILL_LOGIN_FORM', pageId: 'baska-sayfa', username, password }),
  info: () => handle({ type: 'GET_TAB_INFO' }),
  fields: () => {
    const fields = findLogin();
    return fields && { username: nameOf(fields.username), password: nameOf(fields.password), hidden: fields.hiddenPasswords.map(nameOf) };
  },
  visible: (selector: string) => {
    const element = document.querySelector<HTMLElement>(selector);
    return element ? isVisible(element) : null;
  },
};
