# Interface languages

Portuguese is the source language. Every new interface label, button, message,
placeholder, tooltip and accessible label needs English and Spanish versions.

Use `localizedText(portuguese, english, spanish)` for new labels in
`public/js/01-z-interface-translations.js`. Render the Portuguese source through
`translateText` or as interface text. For changing quantities, translate the
whole message with a dedicated rule in `translateText` and add a switching test.
Keep company names, filenames, user content and technical identifiers unchanged.
Use `data-i18n-ignore` for user-provided text where needed.

Run `npm run i18n:check` and `npm test`. The audit checks static markup,
translation calls and platform administration catalogs. Add exceptions only for
language-independent identifiers, units, example addresses and product names.
The exception list is `scripts/interface-translation-exceptions.json`.
Review dynamic messages and language switching in tests when adding new flows.
