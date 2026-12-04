# Actual fork maintenance

## Branches and upstream updates

- `upstream` points to `actualbudget/actual`.
- `fork/main` is the maintained fork branch, based on the upstream `v26.12.0` release.
- Keep fork-specific changes isolated and avoid changing Actual's database schema.
- For an upstream update, fetch tags, rebase `fork/main` onto the selected upstream release, resolve conflicts, then run tests and typechecks before pushing.

## Docker image

Pushing `fork/main` starts `.github/workflows/docker-fork.yml`. After the image boots successfully, the workflow publishes:

- `ghcr.io/butsify/actual-server:fork-main`
- `ghcr.io/butsify/actual-server:sha-<commit>`

Use the branch tag for automatic updates, or a SHA tag to pin a specific build in Portainer. The GHCR package must be public for unauthenticated pulls; otherwise configure registry credentials in Portainer.

## Tracking budget long-term goals

Tracking expense categories display their current long-term goal from the category's automation definition in every month, including past months. This is a display-only correction and does not restore previously overwritten monthly goal values. Tracking cleanup leaves monthly goal values untouched.

## Budget account balance

The current month's budget summary can show a configurable sum of account balances. The selected account IDs are stored as a synced preference; active on-budget accounts are selected by default, while off-budget accounts can be included manually. The same summary is used on desktop and mobile.

## Data safety

Back up Actual's `/data` volume before changing image versions. This fork's cleanup feature does not add database migrations, but upstream releases may change the database format. Do not assume that switching back to an older image is safe after opening the budget with a newer version; restore a compatible backup when rolling back across a schema change.
