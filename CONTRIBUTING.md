# Contributing to Task String

Thanks for helping! Bug reports, ideas and pull requests are all welcome.

## Reporting bugs and ideas

Open an issue using the **Bug report** or **Feature request** template. For bugs, include your OS, browser, phone model, what you expected, what happened, and the relevant lines from `data/taskbridge.log` (remove anything private, especially the pairing code).

Security problems: please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Making a change

1. Fork the repository and create a branch: `git checkout -b fix/short-description`.
2. Read [docs/development.md](docs/development.md) to run Task String from source.
3. Make your change. Keep the hub standard-library-only and the app dependency-free.
4. Add or update tests:
   - parser behaviour → `tests/parser.test.js`
   - hub, sync or API behaviour → `tests/test_hub.py`
   - flows across devices → `tests/e2e/sync.e2e.js`
5. Update the docs in `docs/` and add a line under **Unreleased** in `CHANGELOG.md` for anything users will notice.
6. Run the tests:

   ```bash
   npm test
   npm run test:e2e
   ```

7. Open a pull request and fill in the template.

## Commit messages

Use the imperative mood and say why, for example:

```
Keep reminders for tasks edited after their time

A task moved to a later time today was never reminded, because ...
```

## Style

- Follow `.editorconfig`.
- Python: PEP 8, 4 spaces, line length up to about 120, compatible with Python 3.8.
- JavaScript: 2 spaces, single quotes, semicolons, no build step.
- User-facing text: short, plain English.
