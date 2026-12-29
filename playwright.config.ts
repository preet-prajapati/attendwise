import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir:'./e2e',
  testMatch:'**/*.e2e.ts',
  retries:1,
  use:{
    channel:process.env.CI ? 'chrome' : undefined,
    baseURL:'http://127.0.0.1:4173',
    viewport:{width:390,height:844},
    trace:'retain-on-failure',
    screenshot:'only-on-failure',
  },
  webServer:{
    command:'npm run preview -- --host 127.0.0.1',
    url:'http://127.0.0.1:4173',
    reuseExistingServer:false,
  },
});
