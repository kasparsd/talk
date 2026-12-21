# Agent Guidelines

- This is a greenfield project. Do not spend effort on data migrations, backward compatibility, or preserving behavior for hypothetical existing users.
- Existing project conventions and earlier implementation choices are not constraints: prefer a clean design and change them when a better approach serves the task.
- Keep it minimal. This is a small app for children: every feature and dependency has to earn its place (docs/product.md).
- Create `docs/plans/{feature-description}.md` when starting work on a feature to capture the plan, goals and progress as todos. When it is implemented, move lasting decisions into the canonical docs and delete it.
- README.md is the documentation root. Canonical documentation is organized by concern in `docs/`; update the relevant document in place.
- Always use soft line breaks (not hard) for documentation.
- Target current evergreen browsers. No polyfills.
- Add a release note with every change (docs/releases.md).
