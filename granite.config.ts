import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  appName: 'money-jar',
  brand: {
    displayName: '돈항아리',
    primaryColor: '#F08C00',
    icon: '',
  },
  web: {
    host: 'localhost',
    port: 5174,
    commands: {
      dev: 'vite --host 0.0.0.0 --port 5174',
      build: 'vite build',
    },
  },
  permissions: [],
  outdir: 'dist',
});
