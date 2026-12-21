# Contributing to CampusCore

Follow the [local setup and checks](README.md). Use an isolated MongoDB replica set and synthetic identities. Keep provider keys, payment events, student records, screenshots, documents, and backups out of commits and attachments.

For a bug report, include the affected workspace, browser and screen size, expected and observed behavior, and sanitized steps to reproduce. For issues that expose private data or affect authorization, use the [private reporting process](SECURITY.md).

Keep changes focused. Include a regression test for a confirmed bug when feasible. For an API change, check the authorized role, another role, record ownership, and invalid or empty inputs. For a frontend data change, verify both an existing tab and a newly opened tab. Share the commands and results in your change description.

The project is preparing for its first open-source release. Confirm which code and assets you have permission to contribute before submitting them.
