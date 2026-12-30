# Devin-style frontend for T3 Code

A custom frontend for the T3 Code desktop app, styled after Devin. It is T3 Code's own web app with
changes on top, so every feature still works.

![Sidebar](screenshots/groups.png)

## Install

Install dependencies with `pnpm install`, then:

    devin/install.sh

This builds the web app into `~/.local/share/devin-frontend` (set `DEST` to change it). In T3 Code,
choose "Use Custom Frontend…" and pick that folder. An app already using it reloads by itself.

## Change it

- `devin/check.sh` formats, lints and type-checks the files that differ from T3 Code.
- `apps/web/src/devin.css` holds the colors, type and layout rules.
- `apps/web/src/components/shell` and `components/activity` hold the new parts.

## History

Each commit titled "T3 Code snapshot at pingdotgg/t3code <sha>" holds T3 Code at that upstream
commit, without its history; the commits after it are this frontend. The first was `9bb27ecf`
(2026-12-16) and the latest is `142829be` (2026-12-26). To see all of this frontend's changes:

    git diff $(git log -1 --format=%H --grep='^T3 Code snapshot at')

To move to a newer T3 Code without rewriting history:

    BASE=$(git log -1 --format=%H --grep='^T3 Code snapshot at')
    git diff --binary $BASE HEAD > /tmp/devin.patch
    git fetch https://github.com/pingdotgg/t3code.git main
    git read-tree -u --reset FETCH_HEAD
    git commit --no-verify -m "T3 Code snapshot at pingdotgg/t3code $(git rev-parse --short FETCH_HEAD)"
    git apply --3way /tmp/devin.patch   # then resolve the conflicts
    pnpm install

Then set `APP_VERSION` in `devin/install.sh` to the desktop app's version, run `devin/check.sh`
and the web tests, and commit.

T3 Code is MIT licensed (`LICENSE`). Inter is under the SIL Open Font License
(`apps/web/src/assets/fonts/Inter-LICENSE.txt`). Not affiliated with Cognition or T3 Tools.
