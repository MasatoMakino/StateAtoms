# AGENTS.md

For the project overview and the usage, see [README.md](README.md).

## Development commands

On the host, run pnpm commands only inside the development container, through `devcontainer exec --workspace-folder .`. The container has no Git, so run Git on the host. For the available tasks (build, test, coverage, pre-commit, version), see `.vscode/tasks.json`. For the container design, see `.devcontainer/README.md`.

```bash
# Start the container
devcontainer up --workspace-folder .

# Run the tests
devcontainer exec --workspace-folder . pnpm test

# Type-check
devcontainer exec --workspace-folder . pnpm run build --noEmit

# Lint and check the format
devcontainer exec --workspace-folder . pnpm run lint
```

Biome formats and lints the code.
