# semantic-release-lerna

[**semantic-release**](https://github.com/semantic-release/semantic-release) plugin to publish lerna managed [npm](https://github.com/lerna/lerna) packages to [npm](https://www.npmjs.com).

It is intended to be a drop-in replacement of the `@semantic-release/npm` plugin.

The plugin works in the following way:

- You manage a monorepo using lerna.
- You use semantic-release to automate release handling.
- The plugin will use lerna to check which packages has been updated.
- Package versions are latched (default latching minor and greater), i.e. patches are only published for changed packages but minor and major bumps for all packages. Use `latch` option to configure this.
- Changelog is generated in the project root by semantic-release.

As of now the following features from `@semantic-release/npm` is not supported/implemented:

- `addChannel`.
- `tarball`.
- Only rudimentary support for configuration options.
- Only rudimentary support for authentication verification.
- Only rudimentary support for private packages.

| Step            | Description                                                                                                                                                                                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `generateNotes` | If the plugin option `generateNotes` is true this plugin generate release notes with the commit scope set to a list of affected packages (unless otherwise specificed by the commit message). This option replaces `@semantic-release/release-notes-generator`, do not use both at the same time. |
| `verifyRelease` | When running with `--dry-run`, logs which packages would be bumped (along with the reason for each bump) and an overview of the files that would be updated, without writing to disk.                                                                                                             |
| `prepare`       | Update the `package.json` version and [create](https://docs.npmjs.com/cli/pack) the npm package tarball.                                                                                                                                                                                          |
| `publish`       | [Publish the npm package](https://docs.npmjs.com/cli/publish) to the registry.                                                                                                                                                                                                                    |

## Dependencies

If a package version is bumped all the packages depending (`dependencies`, `devDependencies` and `peerDependencies`) on it will also have the range updated if the range has one of the following formats:

- `1.2.3`
- `^1.2.3`
- `^1.2`
- `^1`

## Install

```bash
$ npm install semantic-release-lerna -D
```

## Configuration

### npm registry authentication

When publishing to the [official registry](https://registry.npmjs.org/), it is recommended to use [trusted publishing](https://docs.npmjs.com/trusted-publishers) for authentication.
See the [npm registry authentication](https://github.com/semantic-release/npm?tab=readme-ov-file#npm-registry-authentication) section for `@semantic-release/npm` for details.

> [!IMPORTANT]
> Trusted publishing requires Lerna v9 or later.
> If you still use an older version you need to either use `NPM_TOKEN` or update your Lerna version.

Each non-private package will need trusted publishing to be enabled.

For alternative registries or when trusted publishing cannot be used the `NPM_TOKEN` environment variable must be set.

### semantic release configuration

The plugin can be configured in the [**semantic-release** configuration file](https://github.com/semantic-release/semantic-release/blob/master/docs/usage/configuration.md#configuration):

```json
{
  "plugins": [
    "@semantic-release/commit-analyzer",
    ["semantic-release-lerna", { "generateNotes": true }],
    "@semantic-release/changelog",
    [
      "@semantic-release/git",
      {
        "assets": [
          "CHANGELOG.md",
          "lerna.json",
          "package.json",
          "package-lock.json",
          "packages/*/package.json",
          "packages/*/package-lock.json"
        ]
      }
    ]
  ]
}
```

## Options

| Option          | Description                                                                                                                                                                                                           | Default   |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `generateNotes` | Set to `true` to enable generating release notes. See `generateNotes` step for more details.                                                                                                                          | `false`   |
| `npmVerifyAuth` | Set to `false` to disable verifying NPM registry credentials.                                                                                                                                                         | `true`    |
| `latch`         | Latches package versions together. If the version bump is at least the given version all packages will be bumped regardless if the package has been touched or not. `"major", "minor", "patch", "prerelease", "none"` | `"minor"` |
| `rootVersion`   | Allow to update version on root `package.json`.                                                                                                                                                                       | `true`    |

## Troubleshooting

### Working tree has uncommitted changes

> lerna ERR! EUNCOMMIT Working tree has uncommitted changes, please commit or remove the following changes before continuing:

Configure `@semantic-release/git` to commit `lerna.json` and `package.json` from the package folders.
See example configuration above.

### Mismatching conventional-changelog-writer and preset versions

> SemanticReleaseError: Mismatching `conventional-changelog-writer` and preset versions.

or

> Error: Cannot modify immutable object

The conventional changelog packages have incompatible versions.
This plugin supports `conventional-changelog-writer` v7, v8 and v9 as long as the preset version is compatible according to the table below:

| `conventional-changelog-writer` | `conventional-changelog-angular` | `conventional-changelog-conventionalcommits` |
| ------------------------------- | -------------------------------- | -------------------------------------------- |
| v9                              | v9                               | v10                                          |
| v8                              | v8                               | v8 or v9                                     |
| v7                              | v7                               | v7                                           |

Writer v9 uses template functions instead of handlebars templates, so presets (and custom `writerOpts` templates) written for v8 or earlier cannot be used with v9 and vice versa.

Assuming you use `conventional-changelog-conventionalcommits` as preset you can verify this with:

    npm ls conventional-changelog-writer conventional-changelog-conventionalcommits

If the versions are not a supported combination according to the table above you need to explicitly install compatible versions:

    npm install conventional-changelog-writer@9 conventional-changelog-conventionalcommits@10

Substitute the versions according to the table above if you need to stay on an older version.
Usually you can get away with removing the packages from `package.json` afterwards as long as the lockfile (e.g. `package-lock.json`) still retains the requested versions of the packages.

If you do not have a configured preset `conventional-changelog-angular` is used by default, same rule applies, use a version combination from the table above.

Also note that the preset is shared with the `@semantic-release/commit-analyzer` and `@semantic-release/release-notes-generator` plugins: `semantic-release` v24 and v25 uses v8 of the conventional changelog packages while `semantic-release` v26 uses v9.
If you configure a preset you should pick the version matching your `semantic-release` version and install the matching `conventional-changelog-writer` version.
