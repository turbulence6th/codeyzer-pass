import { defineConfig } from 'astro/config';

// Statik site: her dil derlemede gerçek bir HTML sayfası olur (arama motoru + sosyal önizleme).
// Çıktı `dist/`: Cloudflare Pages'in yayın klasörü (codeyzer-screen'deki screen.codeyzer.com ile aynı düzen).
export default defineConfig({
  site: 'https://pass.codeyzer.com',
  trailingSlash: 'always',
  build: { format: 'directory' },
});
