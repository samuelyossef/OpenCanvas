# Versioning and releases

espaço.branco uses [Semantic Versioning](https://semver.org/). Each release has a Git tag, a GitHub release, and an entry in [CHANGELOG.md](../CHANGELOG.md).

## Version numbers

The version is written in two files that must match:

- `package.json` (the web app)
- `server/package.json` (the local agent server)

Both lock files (`package-lock.json` and `server/package-lock.json`) carry the same version. `npm version` updates all of them.

From `1.0.0` on:

| Change | Bump | Example |
| --- | --- | --- |
| Bug fix, copy fix, dependency patch with no behavior change | Patch | `1.0.0` → `1.0.1` |
| New feature or provider, or a change users can notice | Minor | `1.0.1` → `1.1.0` |
| Breaking change: removing a feature or provider, or a change that loses saved user data or settings | Major | `1.1.0` → `2.0.0` |

Before `1.0.0`, the same rules applied to `0.x` numbers, and a minor bump could break things.

## Steps for a release

1. **Make sure `main` is green.** CI must pass on the commit to release.
2. **Choose the version** using the table above.
3. **Update the changelog.** Move the entries under `## [Unreleased]` into a new section `## [X.Y.Z] - YYYY-MM-DD`. Group them under Added, Changed, Deprecated, Removed, Fixed or Security. Keep one line per change, and link the pull request.
4. **Bump the version** on a branch:
   ```bash
   npm version X.Y.Z --no-git-tag-version
   npm version X.Y.Z --no-git-tag-version --prefix server
   ```
   Then commit the changelog and the four version files together, with a message such as `Release X.Y.Z`.
5. **Open a pull request** into `main`, and merge it after CI passes.
6. **Tag the merge commit** on `main`:
   ```bash
   git switch main && git pull
   git tag -a vX.Y.Z -m "espaço.branco X.Y.Z"
   git push origin vX.Y.Z
   ```
7. **Create the GitHub release** from the tag. Use the changelog section for the notes. Mark it as the latest release.

## Hotfixes

For a bug in a released version, branch from the tag, fix it, and release a patch version from that branch. Then merge the same fix into `main`. Only the latest version on `main` receives fixes (see [SECURITY.md](../SECURITY.md)).

## Rules for version history

- Never move or delete a published tag. If a release is wrong, release the next version.
- Do not put keys, personal data or private links in release notes or changelog entries.
- The app shows no version number to users. Only the tag and the changelog identify a release.
