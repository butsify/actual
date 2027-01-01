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

## Tracking budget overspending rollover and accept

For expense categories in tracking budgets (desktop and mobile), the balance menu adds two options alongside Actual's permanent rollover (`→`):

- **Roll over overspending to next month (`→|`)**: Applies only from month `M` to `M+1` and only when `M` ends negative. In `M+1`, the negative overspending amount reduces the category's available balance (`leftover = budget + budget-transfer + sum-amount - overspend-rollover-cover`, displayed with a `→| −X` badge) without inflating `effective-budget`, `total-budgeted`, `total-saved`, or modifying the stored base budget used by templates, averages, goal rings, or tracking cleanup. It resets automatically in `M+2`. Tracking cleanup leaves categories with one-month overspending rollover untouched.
- **Accept overspending (`✓`)**: Stores the accepted negative balance threshold for `(month, category)`. While the balance remains at or above that threshold, the category is excluded from the mobile overspending banner. Deeper spending re-triggers the warning. Tracking cleanup still covers accepted overspending from source leftovers when available.
- **Status coloring**: All handled overspending states (permanent rollover `→`, one-month overspending rollover `→|`, and accepted overspending `✓`) display both the negative balance and indicator in orange (`theme.warningText`). Unhandled overspending stays red (`theme.budgetNumberNegative`).

Both markers are stored in Actual's existing CRDT `preferences` table (`tracking-overspend-rollover-<month>-<categoryId>` and `tracking-overspend-accepted-<month>-<categoryId>`) with no database schema changes.

## Rollover-adjusted tracking savings

Past and current tracking budget summaries compute `adjusted-saved = real-saved + total-rollover-in - total-rollover-out` across all visible expense categories, accounting for both permanent rollover (`→`) and one-month overspending rollover (`→|`). Because `rollover-in(M+1) === rollover-out(M)` for every category, monthly savings telescope exactly to bank cashflow across consecutive months with zero loss.

- **Past months** display `adjusted-saved` as the headline `Saved:` / `Overspent:` value (desktop and mobile).
- **Current month (Variante A)** keeps `Projected savings:` (`total-saved`) as the headline value and displays the live `adjusted-saved` figure directly underneath.
- **Transparency**: Desktop tooltips and the mobile Budget Summary modal break down `Bank cashflow`, `From previous month`, `To next month`, `Actual (adjusted)`, and `Difference`.

## Tracking budget transfers (Umschichtungen)

Tracking budgets support explicit monthly budget transfers between visible expense categories (desktop and mobile):

- **Overlay storage (zero schema changes)**: Transfers for each month are stored as a JSON array in Actual's existing CRDT `preferences` table under `tracking-budget-transfers-<YYYY-MM>`.
- **Base budget untouched**: Each category's net transfer delta is placed in the spreadsheet cell `budget-transfer-<categoryId>`. `effective-budget = budget + budget-transfer`, and `leftover = budget + budget-transfer + sum-amount + (prevCarryover ? prevLeftover : -overspend-rollover-cover)`. Stored base budgets remain unchanged for templates, averages, goal rings, and copy-last-month, and month-level `total-budgeted` / `total-saved` remain invariant because transfers sum to `0`.
- **Strict available-balance cap**: Transfers are limited to the source category's positive available balance (`leftover > 0`), enforced both in the modal preview/validation and on the server.
- **Visibility & removal**: Affected budget cells show `⇄ +X` / `⇄ −X` badges with full source/target breakdowns, balance menus offer transfer/cover/manage actions, and month headers show a `⇄ N` indicator when transfers exist for 1-click removal. Covering an overspent category back to `>= 0` clears stale accepted/rollover markers.

## Budget account balance

The budget page can show a configurable sum of current account balances. Configure included accounts under Settings > Budget; active on-budget accounts are selected by default, while off-budget accounts can be included manually. The selection is synced across devices. The balance appears below the mobile month selector and in the current month's desktop summary. It uses Actual's account balances, including recorded future transactions, and is not a historical month-end or bank-reported balance. The mobile label makes clear that the amount is current even when viewing another month.

## Mobile UX, server-side bank sync, and Web Push

- **Scroll restoration**: Mobile transaction lists persist and restore scroll position per route across transaction edits.
- **1-click note clearing**: Mobile transaction and split editors provide a `×` button inside the Notes field when text is present.
- **Manual-only client bank sync**: Pull-to-refresh on mobile accounts and account transactions performs a budget-only sync (`dispatch(sync())`) to avoid unnecessary bank API calls. Manual bank sync runs from the Bank Sync page (all accounts or per account).
- **Scheduled server-side bank sync**: `sync-server` runs linked budgets through `@actual-app/api` in a short-lived subprocess on a configurable schedule (`ACTUAL_BANK_SYNC_TIMES`, default `08:00,18:00` in `ACTUAL_BANK_SYNC_TZ` / `TZ`, default `Europe/Berlin`) using a temporary loopback session token.
- **Web Push notifications**: Built-in RFC 8291/8292 Web Push (`node:crypto`, zero extra dependencies) auto-generates VAPID keys in `/data/push-vapid.json` (or reads `ACTUAL_PUSH_VAPID_*` env vars), stores subscriptions in `/data/push-subscriptions.json`, and notifies subscribed browsers on newly imported non-transfer on-budget expenses and scheduled sync failures.

## Data safety

Back up Actual's `/data` volume before changing image versions. This fork's cleanup feature does not add database migrations, but upstream releases may change the database format. Do not assume that switching back to an older image is safe after opening the budget with a newer version; restore a compatible backup when rolling back across a schema change.
