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

The budget page can show a configurable sum of current account balances. Configure included accounts under Settings > Budget; active on-budget accounts are selected by default, while off-budget accounts can be included manually. The selection is synced across devices. The balance appears below the mobile month selector and in the current month's desktop summary. It uses Actual's account balances, including recorded future transactions, and is not a historical month-end or bank-reported balance. The mobile label makes clear that the amount is current even when viewing another month.

## Data safety

Back up Actual's `/data` volume before changing image versions. This fork's cleanup feature does not add database migrations, but upstream releases may change the database format. Do not assume that switching back to an older image is safe after opening the budget with a newer version; restore a compatible backup when rolling back across a schema change.
