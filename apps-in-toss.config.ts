import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  appName: 'money-jar',

  // SDK 3.x에서 brand는 deprecated지만, TDSMobileAITProvider가 getAppsInTossGlobals()로
  // 이 값을 읽어 버튼 색을 정한다. 지우면 주황 버튼이 기본 토스 블루로 바뀐다.
  // (`npx ait migrate v3`도 이 값은 남긴다.)
  brand: {
    primaryColor: '#F08C00',
  },

  webView: {},
  permissions: [],
  webBundleDir: 'dist',
});
