# Copilot Instructions

## Contributions

- Make every contribution through a pull request; do not commit changes directly to a shared branch.

## Database Models

- Declare model indexes in the Sequelize model `indexes` option, not with attribute-level `unique`/`index` flags. Give every index an explicit, stable `<table>_<columns>_idx` name, list its fields in `fields`, and set `unique: true` on the index when needed. Do not rely on Sequelize or the database to generate index names.

## Feature and Fix Requests

- Inspect the relevant existing tests before changing behavior. Add or update tests to cover the change and any important regression cases.
- Run `npm test` and verify the configured global coverage thresholds remain satisfied: at least 80% statements and 80% lines. Do not weaken the thresholds to make a run pass.
- Keep `Readme.md` synchronized with user-visible changes, including supported behavior, configuration, and usage. Update it in the same change when any of those change.

## Version Requests

When explicitly asked to prepare or make a new version:

- Check dependencies for known vulnerabilities with `npm audit`. Fix vulnerabilities when a safe, compatible remediation is available; report any that cannot be safely resolved.
- Update the package version in `package.json` and its matching version in `package-lock.json`.
- Add a new top section to `Changelog.md` for the version, summarizing the changes.
- Keep `Readme.md` synchronized with any user-facing changes included in the release.
