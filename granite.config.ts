import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  appName: 'money-jar',
  brand: {
    displayName: '돈 항아리',
    primaryColor: '#F08C00',
    icon: 'https://static.toss.im/appsintoss/30535/5daa818a-1979-4ce5-9572-47ae4cbd56bd.png',
  },
  webViewProps: {
    type: 'partner',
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
