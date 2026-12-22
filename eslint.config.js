import js from "@eslint/js";
import globals from "globals";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";

// Flags any local binding named `t` that hides the i18n `t` function (the cause of
// "t is not a function" in toasts). Keep the translation function unshadowed.
const noShadowTranslate = {
  meta: {
    type: "problem",
    messages: {
      shadow: "'t' shadows the translation function 't' imported from i18n. Rename this variable.",
    },
  },
  create(context) {
    return {
      "Program:exit"() {
        for (const scope of context.sourceCode.scopeManager.scopes) {
          if (scope.type === "module" || scope.type === "global") continue;
          for (const variable of scope.variables) {
            if (variable.name !== "t" || variable.identifiers.length === 0) continue;
            let upper = scope.upper;
            while (upper) {
              const outer = upper.set.get("t");
              if (outer?.defs.some((d) => d.type === "ImportBinding")) {
                context.report({ node: variable.identifiers[0], messageId: "shadow" });
                break;
              }
              upper = upper.upper;
            }
          }
        }
      },
    };
  },
};

export default [
  {
    ignores: [
      "dist",
      "node_modules",
      "vendor",
      "src/components/extend/**",
      // Untracked local folders: agent worktrees, backups and old copies of the app.
      ".claude/**",
      "_*/**",
      "backup-*/**",
      "espaco-branco-mvp*/**",
    ],
  },
  {
    files: ["**/*.{js,jsx}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { react, "react-hooks": reactHooks, local: { rules: { "no-shadow-translate": noShadowTranslate } } },
    rules: {
      ...js.configs.recommended.rules,
      // Errors that would be real bugs at runtime.
      "no-undef": "error",
      "react/jsx-uses-vars": "error",
      "react/jsx-uses-react": "error",
      "react-hooks/rules-of-hooks": "error",
      // Unused variables and imports are errors now that the backlog is clean.
      "no-unused-vars": ["error", { varsIgnorePattern: "^_", argsIgnorePattern: "^_", caughtErrors: "none" }],
      "react-hooks/exhaustive-deps": "warn",
      "local/no-shadow-translate": "error",
    },
  },
];
