import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: 'Neptune Capture',
    default_locale: 'en',
    description: '__MSG_description__',
    permissions: ['activeTab', 'scripting', 'clipboardWrite', 'storage'],
    action: { default_title: 'Neptune Capture' },
  },
});
