# Saved-data compatibility fixtures

`saved-portfolio-v1.json` is an anonymized, hand-authored snapshot of the saved-data contract on December 16, 2026. It is independent of `src/content/portfolio.json` and contains no real owner information. Its media references are supplied by the isolated preservation test, not production assets.

Keep this historical fixture intact when changing the schema. Do not regenerate it from the current template or add newly required fields merely to make a test pass. A breaking schema change needs a compatible default or an explicit lossless migration; add a separate fixture for the newer format. Intentionally blank text, false flags, empty arrays, item order, stable identifiers, unresolved text styling, and external references are preservation cases, not omissions to repair.
