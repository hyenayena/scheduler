# How jobs run

The runner, the two kinds of job, output, data files and risks. Back to the [README](../README.md).

## The runner

- **Lives in yena:** jobs run while a yena app is open. A run that fell while yena (or the container) was down runs once when yena opens; a repeating job then goes on from its next slot after now (missed runs are not repeated).
- **One per container:** the first yena process takes `runner.lock` (pid and process start time); other yena windows only manage jobs. A lock left by a dead process is taken over.
- **Order:** due jobs are checked every 15 s. Scripts run side by side, console lines one after another. A job does not start again while its previous run is still going.
- Each run prints a line such as `[scheduler] #2 backup (sh): ok in 1.4 s` above the chat, and is logged in `runs.jsonl`.

## `cmd` jobs

The line goes through the console's command bridge with caller `scheduler`. Timeout 10 min.

| Command's policy | A job you added | An assistant's or a legacy job |
|---|---|---|
| `safe` | runs | runs |
| `confirm` | runs without asking (you approved it at `add`) | declined |
| `deny` | refused | refused |

A refused or declined run is recorded as `refused` with the bridge's reason. While another assistant command runs, the line waits 30 s and tries again.

## `sh` jobs

They run only for jobs you added. An assistant's or legacy `sh` job never runs: the run is `refused`, a repeating job is paused, a one-time job ends, and the notice says so.

- **How:** `/bin/sh -c <script>` in the yena root (`host.build.root.path`, else the process cwd), in its own process group, killed after 10 min.
- **Output:** stdout and stderr are captured (the last 64 KiB, the last 2 KB kept in the log).
- **Environment** (`src/env.ts`): every credential-looking variable is left out (names with `TOKEN`, `SECRET`, `KEY`, `AUTH`, `PASSW`…, URLs with `user:pass@`), and so is the ssh-agent (`SSH_AUTH_SOCK`, `SSH_AGENT_PID`), as the claude chat's Bash does. A script that needs a secret reads it itself.

## Masking

Output and notes are masked with the host's redactors (`Logger.redact`: registered secrets plus the built-in patterns) before `runs.jsonl` stores them, and again when `show`/`log` print them, because those subcommands are `safe` for the assistant. On a host without `Logger.redact` they stay as they are.

## Activity row

Jobs report their activity to the host topic `yena.activity` through core's `reportActivity`, so the console panel's activity row shows the running ones: `running` when they start, `ok` or `failed` when they settle, `gone` when a busy command is delayed. The label is `job #<id>` with the name, never the line or script. The module has no events of its own.

## Data

Under `<YENA_DATA>/scheduler` (0600 files, 0700 dir):

| File | What it holds |
|---|---|
| `jobs.json` | `{v: 1, nextId, jobs: [{id, name?, by: user\|assistant\|legacy, schedule, when, action, next, paused?, createdAt, runs, lastRun?, lastStatus?}]}`. Written atomically; a file that cannot be read is moved aside to `jobs.json.broken-<time>` |
| `runs.jsonl` | One line per run: `{id, at, ms, status: ok\|error\|timeout\|refused, note?, output?}` and the job's `by`; the latest 300 are kept |
| `runner.lock` | The runner's pid |

- `action` is `{kind: 'cmd', line}` or `{kind: 'sh', script}`.
- `schedule` is `{kind: 'once', at}`, `{kind: 'every', everyMs, anchor}` or `{kind: 'cron', expr}`; times are epoch ms.

**Legacy jobs:** a stored job without a valid `by` (every job from before 0.3.0) is read as `legacy` and treated like an assistant's job. Recreate it with `scheduler add` as the user to restore its pre-approval. `list` and `show` tag assistant and legacy jobs.

## Limits and known risks

- **Rights:** a scheduled script runs with yena's rights, outside the chat's permission prompts. Your job runs unattended and pre-approved, even for `confirm` commands: the approval is the `add`.
- **"Always allow" for `scheduler add`:** an assistant can add only `safe` lines. Until `scheduler add` is asked about every time (`askEveryTime`, ISO-0, not shipped), you can still "always allow" it in the chat; that only lets the assistant schedule `safe` lines.
- **Nesting:** the kit resolves at most 8 subcommand levels at `add` (the bridge has no limit; run time still enforces).
- **Copied code:** the env scrub (`src/env.ts`) is still a copy of claude's.
- **Concurrent changes:** two yena processes changing jobs at the same moment can lose one change (each write is atomic, read-modify-write is not).
- **Shutdown during a run** leaves it unrecorded: a repeating job runs again at its next slot, a one-time job at the next start.
- **Not there:** catch-up of several missed runs, jitter, a per-job time zone.

## Code

| File in `src/` | What it holds |
|---|---|
| `index.ts` | The plugin; the cwd for scripts |
| `commands.ts` | The `scheduler` command |
| `schedule.ts` | Durations, times, cron, next run |
| `store.ts` | `jobs.json`, `runs.jsonl` |
| `runner.ts` | Lock, ticks, running `cmd` and `sh` jobs |
| `env.ts`, `log.ts` | The scripts' environment, logging |
| `deps/core.ts` | The only import of core: `resolveCommandLine`, `reportActivity` and the `ActivityReport` type from its kit `text.ts` |
