import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["dist/**", "artifacts/**", ".wrangler/**"] },
  js.configs.recommended,
  { files: ["public/**/*.{js,mjs}"], languageOptions: { globals: globals.browser } },
  {
    files: ["extension/**/*.js"],
    languageOptions: {
      sourceType: "script",
      globals: { ...globals.browser, ...globals.webextensions, PredictMarkets: "readonly", PredictCards: "readonly" },
    },
  },
  { files: ["extension/background.js"], languageOptions: { globals: globals.serviceworker } },
  { files: ["worker/**/*.mjs"], languageOptions: { globals: globals.worker } },
  { files: ["scripts/**/*.mjs", "tests/**/*.mjs", "eslint.config.mjs"], languageOptions: { globals: globals.node } },
  { files: ["scripts/browser-check.mjs", "tests/*browser.test.mjs"], languageOptions: { globals: { ...globals.browser, ...globals.webextensions } } },
];
