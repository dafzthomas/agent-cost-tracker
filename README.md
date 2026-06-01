# Agent Cost Tracker

`agent-cost-tracker` (CLI binary: `act`) is a local-first TypeScript CLI + dashboard for tracking AI usage spend from your own logs.

It helps you answer practical questions:

- How much did this project/session cost?
- Which model-provider pairs are most expensive?
- Which commands/agents are driving costs?
- Can I export a summary for reporting?

## Positioning: local-first, no telemetry

This MVP keeps everything on disk:

- Configuration is written to `.act/config.json` in the current directory.
- Usage + model pricing is stored in a local SQLite file at `.act/agent-cost-tracker.sqlite`.
- No external telemetry, analytics, or usage forwarding is enabled by default.
- The command parser and pricing logic run entirely in your machine process.

## Install from clone

```bash
git clone https://github.com/<org-or-user>/agent-cost-tracker.git
cd agent-cost-tracker
npm install
npm run build
npm link
```

This exposes `act` in your shell.

You can also run without linking (useful in a repo):

```bash
npm run dev -- init
```

## Build and test

```bash
npm run build
npm run test
```

## CLI usage

### `act init`

Creates local config/database:

```bash
act init
```

### `act record`

Manually record one usage event:

```bash
act record \
  --provider openai \
  --model gpt-5.5 \
  --project agent-cost-tracker \
  --agent codex \
  --command review-pr \
  --session abc123 \
  --input-tokens 12000 \
  --cached-input-tokens 4000 \
  --output-tokens 2800
```

### `act import`

Import normalized JSONL/JSON usage files:

```bash
act import examples/usage.normalized.jsonl
```

### `act report`

Print a summary:

```bash
act report --since 7d
```

### `act export`

Export a markdown report:

```bash
act export --format markdown
```

### `act models`

List configured model pricing:

```bash
act models
```

### `act prices set`

Update model pricing values in local SQLite:

```bash
act prices set openai gpt-5.5 \
  --input 5 \
  --cached-input 0.5 \
  --output 30
```

### `act dashboard`

Start local dashboard:

```bash
act dashboard --port 4317
```

Open `http://localhost:4317` in a browser.

## Normalized usage record shape

`act import` accepts normalized records like:

```json
{
  "timestamp": "2026-06-01T12:00:00Z",
  "provider": "openai",
  "model": "gpt-5.5",
  "project": "agent-cost-tracker",
  "agent": "codex",
  "command": "review-pr",
  "input_tokens": 12000,
  "cached_input_tokens": 4000,
  "output_tokens": 2800,
  "metadata": {
    "session_id": "abc123"
  }
}
```

The importer also supports alternate token/timestamp field names commonly used by provider payloads, and OpenAI-style usage formats.

## Pricing note

Seed prices are loaded from `seed/prices.json` and seeded into the local DB on first initialization.  
They are editable and should be treated as adjustable defaults:

- Use `act prices set <provider> <model> --input ... --output ...` (optionally `--cached-input ...`) to override.
- Re-verify pricing periodically because model prices change and can materially affect reports.
- For normalized imports, `input_tokens` means uncached input tokens when `cached_input_tokens` is present. OpenAI-style imports subtract cached prompt tokens automatically.

## Dashboard screenshot

![Dashboard screenshot](docs/dashboard.png)

## Roadmap

- Add more provider-native import adapters.
- Add richer filters (by agent, model, and date ranges beyond `--since`).
- Add budget/threshold alerts.
- Add richer export targets (CSV/TSV, accounting-safe formats).
- Improve dashboard visuals and session drill-down behavior.

## License

MIT. See `LICENSE`.
