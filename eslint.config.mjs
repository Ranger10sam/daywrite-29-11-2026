import expo from "eslint-config-expo/flat.js";

export default [
  ...expo,
  {
    ignores: [
      "node_modules/**",
      "android/**",
      "ios/**",
      "supabase/**",
      "modules/**",
      "plugins/**",
      ".bootstrap/**",
      "dist/**",
    ],
  },
  {
    rules: {
      "react/no-unescaped-entities": "off",
      "import/no-unresolved": "off",
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
];
