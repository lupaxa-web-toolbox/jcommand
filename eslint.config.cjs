module.exports = [
  {
    ignores: ["**/*.min.js", "node_modules/**"],
  },
  {
    files: ["**/*.js", "**/*.cjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: {
        jQuery: "readonly",
        module: "readonly",
      },
    },
  },
];
