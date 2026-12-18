import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // `any` is allowed only with an explanatory comment (AGENTS.md); the comment requirement is enforced in review.
      "@typescript-eslint/no-explicit-any": "error",
      // Nest providers inject classes by value; type-only imports would break `@Inject(Class)`.
      "@typescript-eslint/consistent-type-imports": "off",
    },
  },
);
