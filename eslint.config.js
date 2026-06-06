import js from "@eslint/js";
import globals from "globals";

export default [
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        ...globals.node,
        ...globals.commonjs
      }
    },
    rules: {
      "no-unused-vars": "warn",
      "no-console": "off", // We use console.error for safe logging
      "no-constant-condition": "warn"
    }
  }
];
