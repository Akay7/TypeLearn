import { createI18n } from 'vue-i18n'

import de from './locales/de.json'
import en from './locales/en.json'
import fr from './locales/fr.json'
import hu from './locales/hu.json'
import ru from './locales/ru.json'
import th from './locales/th.json'

// The catalogs are plain JSON (see docs/translation.md). en.json is the reference: it holds every key, and every
// other locale is translated from it and falls back to it. Keys are nested
// objects grouped by the component that owns the text, and components look
// them up by dotted path: t('settings.button.label'). Never a flat
// 'settings.button.label' key, so a file never mixes both shapes.
//
// A translation may be incomplete — a volunteer translates some strings of a
// language and not the rest — and src/locales/__tests__/keys.test.ts allows
// that, since the missing strings fall back to English.

// The languages the interface is translated into, in the order the language
// control lists them. stores/settings.ts imports this list to validate the
// persisted choice and the browser default; this module only owns the catalogs.
export const SUPPORTED_LANGUAGES = ['en', 'fr', 'de', 'th', 'ru', 'hu'] as const

/** An interface language. */
export type Language = (typeof SUPPORTED_LANGUAGES)[number]

/** Whether `value` names an interface language. */
export function isLanguage(value: unknown): value is Language {
  return (SUPPORTED_LANGUAGES as readonly unknown[]).includes(value)
}

/** Every key a component may look up, as en.json defines it. */
export type MessageSchema = typeof en

// Editor completion for t() keys in every component. It completes but does not
// check: vue-i18n's t() accepts any string, so a misspelled key still compiles
// and renders as the key itself. src/locales/__tests__/keys.test.ts guards the
// catalogs; nothing guards a component's key but reading it.
declare module 'vue-i18n' {
  export interface DefineLocaleMessage extends MessageSchema {}
}

/** A catalog as the JSON files hold it: strings, nested under objects. */
type Catalog = { [key: string]: string | Catalog }

// A translation tool can write a string nobody has translated yet as "" instead of leaving
// the key out, and vue-i18n renders "" as it is: a blank button. Dropping blanks,
// at every level of nesting, makes those keys fall back to English, the same as
// keys that are missing.
function withoutBlanks(catalog: Catalog): Catalog {
  return Object.fromEntries(
    Object.entries(catalog)
      .filter(([, value]) => value !== '')
      .map(([key, value]) => [key, typeof value === 'object' ? withoutBlanks(value) : value]),
  )
}

export const i18n = createI18n<[MessageSchema], Language, false>({
  // Composition-only: every component here already uses <script setup> and
  // reads the store through the Composition API, so the legacy $t-via-options
  // path buys nothing and legacy: false is what makes useI18n() usable at all.
  legacy: false,
  locale: 'en',
  fallbackLocale: 'en',
  // Only en.json is complete; every other catalog may lack any key and falls
  // back to it. vue-i18n's types want every locale to match the schema, which
  // is exactly what a partial translation does not do, so the catalogs are
  // given that type here rather than claimed complete one by one.
  messages: Object.fromEntries(
    Object.entries({ en, fr, de, th, ru, hu } as Record<Language, Catalog>).map(
      ([locale, catalog]) => [locale, withoutBlanks(catalog)],
    ),
  ) as Record<Language, MessageSchema>,
})

// A string that depends on a number, such as "{count} symbols", is stored
// the way the i18next v4 format stores plurals: one key per CLDR plural
// category the language has, e.g. 'sentence.symbolCount_one', '_few',
// '_many' and '_other' for Russian, but only '_other' for Thai. vue-i18n's own
// "a | b | c" plurals would reach translators as one raw string instead of one
// field per form. A form the active language has not translated yet uses its
// '_other' form. If the language has neither, the English form for the number
// is used. The English form has to be picked by English's own rules, since
// English has no '_few' to fall back to.
export function tPlural(key: string, count: number): string {
  const { t, te, locale } = i18n.global
  // te() with a locale checks that locale alone. Without one it would also
  // find the English form and report the active language as having it.
  const has = (form: string) => te(form, locale.value)
  const form = (lang: string) => `${key}_${new Intl.PluralRules(lang).select(count)}`
  const own = form(locale.value)
  const chosen = has(own) ? own : has(`${key}_other`) ? `${key}_other` : form('en')
  return t(chosen, { count })
}
