import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,

  
  ...nextTs,
  // Owner-notification module is intentionally CommonJS (.js) and is imported
  // by the TypeScript order route; `require` is correct there.
  {
    files: ["src/lib/notify.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next.*/**",
    "out/**",
    "build/**",
    "deploy-staging/**",
    // Local copy of the app used to assemble cPanel uploads — not source.
    "deploy-app/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "server.js",
    "next-env.d.ts",
    // Image WebP tooling — Node CommonJS CLI scripts, not app source.
    "scripts/convert-images.js",
    "scripts/delete-originals.js",
  ]),
]);

export default eslintConfig;