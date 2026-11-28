/// <reference types="vite/client" />

// What the app reads from `import.meta.env`, beyond the variables Vite itself
// defines. Every variable is optional: graphql.ts falls back to the
// same-origin path when one is unset.
interface ImportMetaEnv {
  readonly VITE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
