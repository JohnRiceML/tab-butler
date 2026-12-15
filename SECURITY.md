# Reporting a security issue

Please report problems with Goobi to [JohnRiceML](https://github.com/JohnRiceML), the repository maintainer. For a sensitive issue, use **Security → Report a vulnerability** if available. Otherwise [request a private contact](https://github.com/JohnRiceML/tab-butler/issues/new?title=Private%20report%20contact%20request) without posting technical details.

Include your Goobi version, browser version and a minimal reproduction with fictional data. Leave out API keys, tokens, profile exports, live account data and private screenshots. Revoke any exposed credentials with the provider.

## Protect your installation

- Download from this repository. A checksum helps detect transfer errors, but is not a publisher signature.
- The GitHub build is unpacked. Keep its folder private, install updates manually and review the permissions.
- Save API keys only in the extension settings. Goobi stores them locally in the browser profile. Do not share that profile or a development build.
- The optional social integrations can read page content on supported sites when enabled. Read the [privacy notice](PRIVACY.md) and platform restrictions before opting in.
