# GitHub handoff checklist

The GitHub download is an unpacked Chrome beta. Keep release preparation separate from publishing a tag, GitHub Release or store listing.

## Check every download

1. In a clean checkout, run `npm run setup` and `npm run verify`. The check includes typechecking, the zero-key test suites, an MV3 build and permission checks.
2. With zip and unzip installed, run `npm run package:chrome`. Review the version in the manifest, packages and changelog. Inspect `downloads/goobi-chrome.zip` and its SHA-256 file. The archive must contain only the allowlisted production files with the manifest at the root. Never package a working directory or watch build.
3. Run `node extension/scripts/package-chrome.mjs --check` after a clean build to compare every file and the checksum. Check staged files and scan both the outgoing commits and extracted ZIP for secrets. Exclude personal data and account screenshots.
4. To check the actual ZIP, set `CHROME_FOR_TESTING` to your Chrome for Testing executable and run `node extension/scripts/smoke-chrome.mjs`. The script creates an offline temporary profile. Verify the welcome tab, Try a sample, a batch of fictional links, one pick per author, stars across reload, skip, undo, completion and missing-key validation. Quit the temporary browser to dispose of its profile.
5. Check the upgrade path with a previously configured install. Refresh existing X and LinkedIn tabs. Confirm saved settings survive, disabled integrations stay off, and Daily Five opens from the toolbar. Use only authorized test accounts for provider testing. Confirm the actual account, billing and disclosure state before enabling any paid provider. See [the maintainer test plan](../HANDOFF.md).
6. Check the README download URL from an unauthenticated client after pushing. Compare the downloaded SHA-256 to the local archive. Verify CI for the pushed commit.

## Boundaries

- Free mode accepts user-supplied links and notes. New users can try it without a provider or social account. Previously enabled integrations keep their own settings.
- The optional social integrations read rendered website content. They can send post text to external providers after opt-in. They must never click a social action, fill a composer or submit a post. Review [X’s automation rules](https://help.x.com/en/rules-and-policies/x-automation) and [LinkedIn’s extension restrictions](https://www.linkedin.com/help/linkedin/answer/a1341387/prohibited-software-and-extensions). A RapidAPI subscription alone does not establish platform authorization.
- Browser permissions cover tabs for tab reuse and typing handoff, local storage, the side panel, reminder alarms and product favicons. The allowed API hosts are Anthropic, TypeSafe and twitter241 on RapidAPI. Check [the privacy notice](../PRIVACY.md) whenever scopes change.
- Before a store submission, resolve platform and provider permissions, replace unsupported integrations with approved interfaces or omit them, review minimum permissions and single purpose, supply the publisher and support details, and match the listing and dashboard disclosures to a stable hosted privacy notice. This checklist conveys no store or platform approval.
