# Interface translations

The interface supports Portuguese (`pt`), English (`en`) and Spanish (`es`). All rendered UI text, including text added after navigation, is processed by `translateRenderedUi`; it can only translate a phrase when its source text has a catalog entry.

## Rule for new features

For every new visible label, title, placeholder, button, empty state, status message, or accessibility name, call `localizedText(portuguese, english, spanish)` in the markup or message. The helper registers all three versions and returns the Portuguese source for the existing translation observer. It throws if either translation is missing, so a feature cannot silently ship with a Portuguese-only label.

For existing UI strings, add all three versions to the registration list immediately before `translateText` in `public/js/01-base-e-idiomas.js` (the panel is split in `public/js/` and served as `/app.js`). Keep the Portuguese text as the key because the observer stores that source and uses it when the user switches languages without reloading.

For text that includes runtime values (such as a company name or a count), translate the fixed phrase separately from the value or add a parameterized pattern to `translateText`. Do not concatenate a Portuguese sentence around the value and assume the exact-phrase catalog will match it. Keep user-provided names and emails unchanged.

Do not set an already translated English or Spanish string as the source text in a rendered node: the observer would then lose the Portuguese source used to switch languages later. Keep UI text in the catalog and let `localizedText`/`translateRenderedUi` apply the selected language.
