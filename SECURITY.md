# Security policy

CampusCore is preparing its first public release. A supported-version policy will be published with the first maintained release.

Send vulnerability reports through the repository's private vulnerability reporting form once the maintainers enable it. If the form is unavailable, contact the maintainer through an existing private channel and ask for a secure way to send details. Use only synthetic data in reports. Keep passwords, tokens, provider keys, payment data, and student documents out of public issues and pull requests.

Include the affected revision, workspace or API, impact, and enough sanitized context for the maintainer to verify the issue. Share any credential or personal-data exposure privately and promptly.

For an installation, keep secrets in a secret store, apply dependency updates, serve the API over HTTPS, and grant access only to authorized personnel. Treat uploads and database backups as private and back them up together. Consult the release checklist before going live.
