# Releases and release notes

The application version is in `package.json`. [`@wpelevator/changesets`](https://www.npmjs.com/package/@wpelevator/changesets) collects the notes in `.changeset/` and writes the version and [`CHANGELOG.md`](../CHANGELOG.md).

## Adding a note

Add one with every change and commit it:

```bash
npx changesets add --bump patch --summary "Muted people stay muted after reconnecting."
```

For refactoring, tests or contributor docs, where users see no difference, use `npx changesets add --empty`. Write for the person running the server: what behaves differently and what they need to do. Use `minor` for features or changed configuration; `major` is reserved for `1.0.0`.

Pull requests without a note fail CI (`release/*` branches excepted).

## What happens on main

1. A push that changes `.changeset/` runs [prepare-release.yml](../.github/workflows/prepare-release.yml), which opens or updates the `Release <version>` pull request on `release/next`.
2. Merging it runs [tag-release.yml](../.github/workflows/tag-release.yml): tag `v<version>`, GitHub release with the changelog section.
3. That dispatches [publish-image.yml](../.github/workflows/publish-image.yml), which pushes `ghcr.io/kasparsd/talk:<version>` and `<major>.<minor>`.

Every push to `main` also publishes `ghcr.io/kasparsd/talk:edge`. There is no `latest` tag. Each tag includes `linux/amd64` and `linux/arm64`. Docker selects the native image on pull.

[The image workflow](../.github/workflows/image.yml) builds on native GitHub runners. Each architecture keeps its own GitHub Actions cache of final and intermediate layers, including the compiled media worker. Pull requests test without publishing. On main and releases, each runner runs the packaged tests and health check before pushing by digest. The public tag moves only after both jobs succeed.

No secret is involved: everything uses the job's `GITHUB_TOKEN`.

## Repository settings

- Settings → Actions → General → **Allow GitHub Actions to create and approve pull requests** must be on.
- After the first publish, make the package public (package → Package settings → Change visibility), or servers need `docker login ghcr.io`.
