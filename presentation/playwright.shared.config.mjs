import defaultConfig from './playwright.config.mjs';
export default {...defaultConfig,testDir:'./tests',testMatch:'kpi-demo-shared.browser.mjs'};
