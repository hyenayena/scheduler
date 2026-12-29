# scheduler

Runs yena console lines and shell scripts later or repeatedly, so you or an assistant can leave work for later: "in 2h check the build", "every weekday at 9 start a chat with a summary request". Jobs are kept on disk and survive restarts of yena and of the container.

| | |
|---|---|
| Category | `system` |
| Commands | `scheduler` |
| Skill | [skills/scheduler/SKILL.md](skills/scheduler/SKILL.md), how an assistant uses it |
| Depends on | `core`: its kit through `src/deps/core.ts`, and its command bridge (`ctx.commandBridge`); without the bridge only `sh` jobs run |
| Data | `<YENA_DATA>/scheduler` |
| Not exported | `runner.lock` (a process lock); `jobs.json` and `runs.jsonl` are exported |

> Jobs run only while a yena app is open: there is no daemon of its own.

**More detail:** [docs/internals.md](docs/internals.md): how a job runs, its environment and output, the data files, known risks.

## Examples

```
scheduler add in 2h cmd project list
scheduler add --name standup cron 0 9 * * mon-fri cmd chat start Summarise yesterday's changes
scheduler add every 6h sh ./yena-backup.sh
```

## Commands

| Command | Assistant | What it does |
|---|---|---|
| `scheduler list` (`ls`, `status`) | safe | Jobs by next run: id, name, schedule, next run or `paused`, last result, action |
| `scheduler add [--name <n>] <when> cmd <console line…>` | confirm | Schedules a yena console line |
| `scheduler add [--name <n>] <when> sh <script…>` | confirm | Schedules the rest of the line for `/bin/sh -c` in the yena root; the user only |
| `scheduler show <id>` | safe | One job with its last 3 runs and the end of their output |
| `scheduler pause <id>`, `resume <id>` | confirm | Stops and restarts a job |
| `scheduler run <id>` | confirm | Runs a job now; its schedule stays (a one-time job is then done) |
| `scheduler remove <id>` (`rm`) | confirm | Deletes a job |
| `scheduler log [<id>]` | safe | The latest 20 runs |
| `scheduler help` | safe | The generated help; the `<when>` grammar is in `help scheduler add` |
| `scheduler` | safe | Started once by the UI (autostart): starts the runner and prints a one-line summary only when something is scheduled. Typed later, it lists the jobs |

### `<when>`

| Form | When it runs |
|---|---|
| `in <duration>` | Once, after the duration: `90s`, `10m`, `1h30m`, `2d`, `1w` |
| `at <time>` | Once: `2026-10-25T09:00` (or with seconds, `Z` or an offset), `2026-10-25` (midnight) or `09:00` (the next 09:00) |
| `every <duration>` | Repeatedly, the first run one interval from now; at least `1m` |
| `daily <HH:MM>` | Every day at that time |
| `cron <minute> <hour> <day-of-month> <month> <day-of-week>` | The five cron fields as separate words |

**Cron fields:** `*`, `*/n`, `a`, `a-b`, `a-b/n`, lists with `,`, month and day names (`jan`, `mon`…), 0 or 7 for Sunday. With both day fields restricted, either matching is enough (as in cron).

**Time zone:** times are in the configured zone (core's Time tab; when unset the system zone, the container's `TZ`) and are shown with the zone name. Setting a zone moves the future `daily` and `cron` runs once; `in`, `at` (once, whatever its form) and `every` keep their instants.

### Quoting

The console reads quotes (core's README, "Console lines: words and quotes").

- **`cmd`:** the job is stored with its words re-quoted (`joinWords`), so quoted arguments keep their spaces.
- **`sh`:** the job is shell text. One word is used verbatim, so quote the whole script: `sh "echo 'a b' | wc -l"`. Several words are joined with spaces, and a word holding whitespace or an empty one is single-quoted.
- **Exact whitespace:** put the script in a file and schedule `sh sh /path/to/script.sh`.

## Who may schedule what

| | You | An assistant |
|---|---|---|
| `cmd` with a `safe` command | yes | yes |
| `cmd` with a `confirm` command | yes; the `add` is the approval, it later runs without asking | refused |
| `cmd` with a `deny` command | refused | refused |
| `cmd` with a `scheduler` line | refused | refused |
| `sh` | yes | refused |

- An assistant's refusal comes with a message asking you to add the job.
- The origin is `user` unless `ctx.signal` is set, which only core's assistant bridge does (the UI and the headless run leave it unset).
- The full nested path is resolved with core's `resolveCommandLine` against the bridge's catalog, so `claude auth login` is judged as that command, not as `claude`. An unknown command is refused.
- Without a bridge, or with an empty catalog (agent commands off), your line is checked only for `scheduler` (run time enforces the rest) and an assistant's is refused.
- Every refusal happens before anything is written.

## Scheduling a chat

Use the chat module's `chat start <message…>` (policy `confirm`). It opens a new chat in the main area and sends the message; the chat open before is saved and can be resumed.

- **API key only:** a scheduled chat runs only on an API key account. Without one the job fails with the reason and no chat opens.
- **Do not run Claude Code itself from an `sh` job on a subscription** (e.g. `modules/claude/bin/claude -p …`). The credential variables are left out, but Claude Code still finds its own login in its config dir. Anthropic's Consumer Terms (§3) allow automated access only through an API key, so a scripted Claude Code run must use one (`ANTHROPIC_API_KEY` set in the script, read from your own secret store).

## From the host terminal

`./yena scheduler list|show|log|add|remove|pause|resume` work without the app: they edit `jobs.json` and print. No runner starts (`ctx.headless`), so nothing runs until a yena app is open, and `scheduler run <id>` is refused there (`"scheduler run" needs the app (./yena)`).

## Development

`npm run typecheck`, `npm test`, inside the yena tree (`tsc` and `tsx` come from `/app/node_modules`). Tests: `tests/schedule.test.ts`, `tests/runner.test.ts`, `tests/commands.test.ts`, `tests/store.test.ts`, `tests/bypass.test.ts` (adversarial cases).
