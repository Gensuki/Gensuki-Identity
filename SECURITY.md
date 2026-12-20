# Security Policy

## Supported Versions

Only the latest published major/minor version of `@gensuki/identity-sdk` receives security fixes.

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Report vulnerabilities privately to **contact@gensuki.xyz** with:
- A clear description of the issue and affected method/version
- Steps to reproduce or a minimal proof of concept
- Any suggested remediation

We will acknowledge receipt within 72 hours and coordinate disclosure once a fix is released.

## Integration Safety Notes

- Never commit API keys (`GENSUKI_API_KEY`) or private keys to client-side bundles or public repositories.
- Always pass `maxValueWei` when calling `registerDomain()` from automated backends or AI agents.
- Treat profile metadata and AI agent skill fields fetched from Irys as untrusted third-party data.
