# Codex adapter notes

These notes record what Agent Lookout reads from Codex, where each value comes from, and what breaks when Codex changes. The files Codex writes are undocumented and change often, so when the adapter stops working, start here.

Checked on 2026-10-04 against Codex `rust-v0.160.0`, released 2026-10-01 (commit `79b1b66` of [openai/codex](https://github.com/openai/codex)), and the Codex documentation at learn.chatgpt.com. Codex was not installed on the machine where the adapter was written. Everything below comes from Codex's source and documentation and from hand-written files laid out the same way, except the section on the Codex desktop app, which was installed on that machine later the same day and checked against the adapter, and the section on what a session last said, checked on 2026-10-13 against the names and counts of lines in 53 real session files. The names file and the title Codex makes from a first prompt were checked again on 2026-11-23 against `rust-v0.171.0`, from its source alone, and on 2026-11-24 against `rust-v0.172.0` (commit `3d86e43`), which changes neither, nor the session files' names, the lock folder, the turn and token count lines or which threads Codex's lists leave out. **The adapter has not been checked against the Codex CLI or the IDE extension, and the dashboard has not yet been compared with Codex's own list of sessions.**

The code is in `src/collector/adapters/codex/`, and the status mapping is in `src/core/mapping/codexMapping.ts`.

## How it reads Codex, and why

The adapter needs nothing installed and changes nothing: no hooks, no settings, no program run, no network. It reads three things under the Codex folder, all read-only.

Codex documents several interfaces, and none of them can be used that way:

| Interface                                                         | Why it is not used                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `codex app-server`, `thread/list`                                 | Documented, but starting it runs Codex's own start-up work, which writes under the Codex folder (rollout migration and compression). It also reports a thread that another Codex process has open as `notLoaded`, so it gives no live status for those. |
| The shared app-server daemon and its socket                       | Labelled experimental, and only there when the person runs it.                                                                                                                                                                                          |
| Hooks (`~/.codex/hooks.json` or `[hooks]` in config) and `notify` | Each needs the person to edit Codex's config, and hooks need a trust review in `/hooks`. They belong to the approvals milestone, where they are the only way to see an approval wait.                                                                   |
| `codex resume`                                                    | An interactive picker with no JSON output.                                                                                                                                                                                                              |
| `codex cloud list --json`                                         | Lists cloud tasks only, through the person's ChatGPT login.                                                                                                                                                                                             |
| OpenTelemetry (`[otel]`)                                          | Off by default and needs a config edit. It has no idle or waiting event.                                                                                                                                                                                |
| `codex://threads/<id>`                                            | Not documented, so the adapter builds no link to open a Codex session.                                                                                                                                                                                  |

`CODEX_HOME` is the only part of this that Codex documents: "the root for Codex state, including config, auth, logs, sessions", `~/.codex` by default (docs: `config-file/environment-variables.md`). The layout inside it is not documented.

## What it reads

| Path, under the Codex folder                   | How                                                                                                                                                              | How often                                                                                                                                                 |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Codex folder itself                        | One `stat`. Not done when `AGENT_LOOKOUT_CODEX_HOME` is set                                                                                                      | On the first poll, then at most once a minute while it is missing, and on each poll while it has no `sessions/`                                           |
| `sessions/`                                    | Listed, to tell no sessions from a folder that cannot be read                                                                                                    | Every poll                                                                                                                                                |
| `sessions/YYYY/MM/DD/` for today and yesterday | Listed                                                                                                                                                           | Every poll                                                                                                                                                |
| Every other `sessions/YYYY/MM/DD/`             | Listed, never opened, to find the files written to lately in older folders                                                                                       | On the first poll, and then only while an open session is not found: at once, but not within 5 seconds of the last listing, then at most every 30 seconds |
| `sessions/**/rollout-*.jsonl`                  | Opened read-only. The first 2 MiB for the `session_meta` line, the last 8 MiB for the last turn line and the newest token count line, then only what is appended | When the file's size or modified time changes                                                                                                             |
| The same file, for what its session last said  | Opened read-only, the last 256 KB, by position                                                                                                                   | Only when `GET /api/sessions/last-message` asks, at most four files a second, and not again while the file is unchanged                                   |
| `thread-writer-locks/`                         | Listed. Its files are never opened                                                                                                                               | Every poll                                                                                                                                                |
| `session_index.jsonl`                          | Opened read-only, the last 4 MiB at most                                                                                                                         | When its size or modified time changes                                                                                                                    |
| `state_5.sqlite` (or in `CODEX_SQLITE_HOME`)   | Read-only via system `sqlite3` (`id` and `name` of `threads` only), macOS and Linux                                                                              | When `state_5.sqlite` or its `-wal` changes                                                                                                               |

A session file is opened with `O_NOFOLLOW` and `O_NONBLOCK` and read only if the open file is an ordinary file, so a link, a pipe or a device named like a session file is never read and cannot stall a poll. A file not written to for a day, of a session no Codex process has open, is not opened. A file once found is looked at on each poll for as long as it is written to within a day or its session is open, past the day its folder is listed. Yesterday is the local date before today's, however long that day was. The first poll looks at every file with `lstat`, so a session listed before Agent Lookout was restarted is listed after it.

It never reads `auth.json`, `config.toml`, `history.jsonl`, the other SQLite files (`thread_history_1.sqlite`, `logs_2.sqlite`, `queue_1.sqlite` and others), `log/`, `archived_sessions/` or any `.jsonl.zst` file. From `state_5.sqlite` it reads only `threads.id` and `threads.name` — never `title`, `preview` or `first_user_message`.

### The Codex folder

`AGENT_LOOKOUT_CODEX_HOME` if set, then Codex's own `CODEX_HOME`, then `~/.codex`.

When the folder is missing, Codex is reported as not found, with no advice, and the folder is looked for again once a minute. Polls in between touch nothing. When `AGENT_LOOKOUT_CODEX_HOME` names a folder with no `sessions` folder in it, that is an answer, not a missing Codex: the source is watched and lists no sessions. That is how to see the dashboard with Codex present and empty.

### Session files

Path: `sessions/YYYY/MM/DD/rollout-YYYY-MM-DDThh-mm-ss-<thread id>.jsonl`. The folder and the time in the name are in local time, taken when the session was created (`codex-rs/rollout/src/recorder.rs`, `precompute_new_rollout_path`). The thread id is a UUID (v7 for new threads, `codex-rs/protocol/src/thread_id.rs`).

- A reverted session gets a second file, `rollout-<time>-<thread id>_<rollout id>.jsonl`, with the same thread id (`codex-rs/rollout/src/rollout_file_name.rs`). The adapter shows one session per thread, from the file written to most recently.
- `codex resume` appends to the session's original file, which can be in a folder many days old. A resumed session that was compressed is decompressed to `.jsonl` again before Codex writes to it.
- Files untouched for seven days are compressed to `.jsonl.zst` (`codex-rs/rollout/src/compression.rs`, `MIN_ROLLOUT_AGE`). Archived sessions move to `archived_sessions/`.
- A new session's file is not created until its first turn (the recorder defers creation until `persist()`), so a session appears once its first prompt is sent.
- A start-up migration in Codex (`codex-rs/thread-store/src/local/rollout_migration/startup.rs`) can rewrite old files, so a file's modified time does not say when the session was last active. The times inside the file do.
- A session's `lastWriteAt`, which the dashboard shows as how long a working session has been quiet, is the file's modified time all the same, from the `lstat` made on each poll. It is when Codex last wrote anything to the file, a line still being written included. A rewrite by that migration moves it later, which can only make a session look less quiet than it is. A time from before the session's `session_meta` timestamp, or ahead of the clock, is not used. It also counts the files of subagents the session started, those whose `session_meta` names it in `parent_thread_id`, because a session waiting on its subagents writes nothing to its own file while they work. A subagent's own subagents are not counted.
- The SQLite files hold projections of these files. The default paginated history mode still writes the JSON Lines file.

Each line is `{"timestamp":"YYYY-MM-DDTHH:MM:SS.mmmZ","ordinal"?:n,"type":"<item>","payload":{...}}`, with the time in UTC (`codex-rs/history/src/lib.rs`, `RolloutLine`; `codex-rs/history/src/rollout_payload.rs`).

On a poll, the adapter uses three kinds of line and parses no other.

The first `session_meta` line. Kept: `id`, `timestamp` (when the session was created), `cwd`, `source`, `thread_source`, `parent_thread_id`, `attached_thread` (only when it is `true`), `originator` (the program that created the session: `codex_cli_rs` for the Codex CLI, `Codex Desktop` for the desktop app) and `cli_version` (the Codex version that created it). `originator` and `cli_version` are kept only when they are at most 64 characters. Dropped: everything else, including `base_instructions`, `dynamic_tools`, `git`, `creator_user_id`, `creator_account_id`, `model_provider` and `session_id`. The session's id in Agent Lookout is `codex:<thread id>`, with the thread id taken from the file name, which is also how Codex names the lock file and the names file.

Turn lines: `"type":"event_msg"` with `payload.type` of

- `task_started`, which Codex also reads as `turn_started`, when a turn begins,
- `task_complete`, also read as `turn_complete`, when it ends,
- `turn_aborted`, with `reason` `interrupted`, `replaced`, `review_ended` or `budget_limited`, when it is stopped.

Only the type, the line's time, and whether `payload.turn_id` has the form `external-import-turn-<n>` are kept. A turn Codex runs has a UUID for its turn id; the other form marks a turn copied in from another agent (see "Sessions imported from another agent" below). On a poll, message lines, tool calls, commands and their output are never parsed and nothing from them is kept. What a session last said is read apart from the polls, as [What a session last said](#what-a-session-last-said) says.

Token count lines: `"type":"event_msg"` with `payload.type` of `token_count`, which Codex writes after each reply from the model (`codex-rs/protocol/src/protocol.rs`, `TokenCountEvent` and `TokenUsageInfo`, checked at `rust-v0.160.0`). The payload is `{"type":"token_count","info":{"total_token_usage":{…},"last_token_usage":{…},"model_context_window":n},"rate_limits":{…}}`, and each usage holds `input_tokens`, `cached_input_tokens`, `cache_write_input_tokens`, `output_tokens`, `reasoning_output_tokens` and `total_tokens`.

Kept: `input_tokens`, `cached_input_tokens` and `output_tokens` of `info.last_token_usage`, the newest reply's, which the session's details show. `input_tokens` is the whole prompt, cached tokens included, and `output_tokens` includes reasoning, as the provider reports them (`codex-rs/codex-api/src/sse/responses.rs`). Never kept: `total_token_usage`, the session's running totals, `model_context_window`, the other three counts, and `rate_limits`, which holds the account's plan, credits and usage limits.

- A line whose `info` is null, which Codex writes before the first reply, changes nothing.
- Counts that could not be right give a dash, never an older reply's counts: an `input_tokens` of 0, as Codex writes after it compacts a conversation or fills the context window (`fill_to_context_window` sets `total_tokens` alone), a count that is negative or not a whole number, a cached part larger than the input, or an `info` with no `last_token_usage`. The dash lasts until the next reply.
- `total_tokens` is not checked against the input and the output: Codex copies it from the provider, which can count it its own way.
- The newest token line is noted as the tail is read for the last turn line. A working session's token lines come after its `task_started`, and an idle session's just before its `task_complete`. When none has been found by the turn line, at most one more 256 KiB of the file is read for one, within the 8 MiB.
- A subagent's counts are never shown as those of the session that started it.

### What a session last said

Read only when `GET /api/sessions/last-message` asks for a session the last poll listed, from the end of the file that poll read it from: for a reverted session, the file written to last, and never a subagent's file. The code is in `lastMessages.ts`, with the limits every reader of last messages keeps, in `src/collector/messages/tailReader.ts`: the last 256 KB, by position, an answer given again for a second, the file not read again while its size, modified time and identity are unchanged, at most four files a second, shared with every other agent whose last message is read, and what is kept dropped 15 seconds after the last ask or at the first poll that does not list the session. `AGENT_LOOKOUT_LAST_MESSAGE=off` or `AGENT_LOOKOUT_WAITING_TEXT=off` stops it, and no file is opened for it.

Checked on 2026-10-13 against 53 session files written by Codex 0.160.0. Only the names of lines and fields, and how many of each, were looked at. No message was read. Each reply of the model is written twice:

- `{"type":"event_msg","payload":{"type":"agent_message","message":"<text>","phase":null,"memory_citation":…}}`
- `{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"<text>"},…]}}`

Codex writes the `agent_message` just before the assistant message, with the markup it hides taken out (`codex-rs/core/src/stream_events_utils.rs`, `handle_output_item_done` and `finalize_turn_item`). A turn that ends writes `{"type":"event_msg","payload":{"type":"task_complete","last_agent_message":"<text>","turn_id":…,"started_at":…,"completed_at":…}}`, a third copy of its newest reply. `phase` was null on all 1,171 `agent_message` lines, so a note written while working cannot be told from a final answer.

Read backwards from the end, the text is the newest reply's:

- its `agent_message`'s `message`,
- or, when that line is not in what was read, the `output_text` parts of its assistant message, joined with nothing between, as Codex joins them,
- or, when neither is, the `last_agent_message` of the `task_complete` that ended its turn.

With the lines in the order Codex 0.160.0 writes them, an older reply is never taken in place of a newer one: an `agent_message` before another item of the conversation, such as a tool's call, is older than the assistant message after it. Were a reply's two lines written the other way round, an `agent_message` with the same text as the assistant message just before it would be that reply's copy, and older too. One whose markup was taken out differs from that assistant message, cannot be told from the newest reply's own, and would be taken. A prompt typed after the reply does not hide it. A user message, the model's reasoning, a tool's call and its output are never taken. Only a line that names `"event_msg"` or `"response_item"` is parsed, and it is taken by its own `type` and `payload`, so a line quoted inside a prompt or a reply is never taken for one. A line that does not parse is read past. The text is made fit to show by `messageText` in `src/core/text.ts`, at most its last 2,000 characters. The answer has no `tokens`: a Codex session's are on the session already.

`codex-rs/rollout/src/policy.rs` lists what is written. `exec_approval_request`, `apply_patch_approval_request`, `request_permissions`, `request_user_input`, `elicitation_request`, `error` and `shutdown_complete` are transient and never written. So the files hold no sign that a session is waiting for approval, and no line that says a session has ended.

### The lock folder

`thread-writer-locks/<thread id>.lock`, one per session a Codex process has open. Codex creates it when a process starts or resumes a session and deletes it when the session shuts down (`codex-rs/rollout/src/writer_lock.rs`, `codex-rs/thread-store/src/local/live_writer.rs`). It was added in openai/codex#44138, merged on 2026-09-09, and first shipped in 0.155.0. The same folder holds `.coordination.lock`, which is not a session. The folder is created the first time a Codex of that version opens a session.

The adapter lists the folder and never opens, locks or examines its files: opening one could disturb the lock Codex holds on it.

A crash leaves the lock behind. The next Codex to start removes locks no process holds.

Only a Codex of 0.155.0 or later writes locks, and the folder is shared by every Codex that uses the same Codex folder: the Codex CLI, the IDE extension and the desktop app may each bundle a different version. So a missing lock means a session has ended only when the session was created by a Codex that writes locks. For a session whose `cli_version` is older than 0.155.0, a pre-release of 0.155.0, `0.0.0` (a build from source) or missing, a missing lock says nothing: the status follows the file, as it does when there is no lock folder, and the Sources view says some sessions come from an older Codex. A lock that is there means open, whatever the version.

While the folder is missing or cannot be listed, no session is shown as finished, so one that had finished shows as idle. Such a poll is named apart for the poller (`files-without-locks`, not `files`), and is compared only with polls read the same way. So a listing that fails once does not make every finished session seem to start again and finish, in the Events log or in a notification.

### The names file

`session_index.jsonl`: one line per name given to a session, `{"id":"<thread id>","thread_name":"<name>","updated_at":"<time>"}`. Codex appends a line on each rename, and for the title its terminal app makes from the first prompt of a session with no name (`codex-rs/tui/src/app/thread_routing.rs:2273-2297` at `rust-v0.171.0`), and the newest line for an id wins. Such a title can echo what was asked, and can be the prompt itself, whole or cut, as below. Codex rewrites the file only to remove a session's names (`codex-rs/rollout/src/session_index.rs`). Only `id` and `thread_name` are kept.

#### A title made from the first prompt

From `rust-v0.170.0`, when the terminal app's model gives no title, it saves one made from the prompt itself: when the title request fails or gives nothing, when the thread for it cannot start, or when its answer does not parse (`codex-rs/tui/src/app/thread_title.rs:129-135`, `201-212` and `243-251` at `rust-v0.171.0`). `fallback_thread_title` (`thread_title.rs:349-375`) trims the prompt, takes its first 2,000 characters, takes their Markdown out with pulldown-cmark, keeping only text and code, with a space for each line break, rule and end of a block, collapses the whitespace, and keeps the result whole up to 60 characters, or cuts it to 59, trims its end and adds `…`, so that 58 or 59 characters come before the `…`. It runs pulldown-cmark, 0.10.3 in Codex's `Cargo.lock`, with no options (`Parser::new`, `thread_title.rs:354`), so it makes no curly quotes or dashes of its own. The prompt is the message's text items, each cut to what follows the last `## My request for Codex:`, which the app puts after an editor's context (`codex-rs/tui/src/user_prompt.rs:44-53`), joined with a space (`thread_title.rs:392-404`). A title from the model is at most 36 characters (`thread_title.rs:34`, `513-537`). Its instructions ask for no trailing punctuation (`thread_title.rs:336-345`), but nothing takes out a `…`, so a title of the model's that ends with one and is the start of the prompt, as compared below, is passed over too.

Such a name is the prompt, whole or cut, so `firstPrompt.ts` passes it over and the session takes its folder's name. It does not run Codex's Markdown reader. In the bytes `rolloutFile.ts` read for the `session_meta` line, it finds the first `event_msg` line with a prompt that is not whitespace alone, as Codex passes a message whose text trims to nothing (`thread_title.rs:392-404`). In a legacy session that is a `user_message`, and the prompt is its `message`. In a paginated one, which new sessions are when Codex keeps its state database (`codex-rs/app-server/src/request_processors/thread_processor.rs:1626-1629`), it is an `item_completed` whose `item.type` is `UserMessage`, and the prompt is its `text` items (`codex-rs/rollout/src/policy.rs:142-156`, `232-284`). The `response_item` copy written before it is never used. The line is walked as bytes with the Muse Code adapter's walker, and the prompt's JSON escapes are undone into bytes in memory.

The prompt is trimmed, as Codex trims it, and cut to its first 2,000 characters, counted by their UTF-8 lead bytes, as Codex cuts it before it reads the Markdown. Every line of it that opens or closes a fenced code block is left out, paired as CommonMark pairs them: an opening fence is up to three spaces and then three or more backticks with no backtick in the rest of the line, or three or more tildes, and the closing one is the same mark, at least as many of it, followed only by spaces or tabs. The lines between are kept, since Codex keeps a block's text but not its fences or its language, and a block never closed runs to the end. A line such as ` ```npm test``` ` is a code span, and kept. The prompt's backslash escapes of ASCII punctuation are undone. Then HTML's open and closing tags, comments, processing instructions, declarations and CDATA sections, as CommonMark's grammar for raw HTML has them, such as `<kbd>`, `<T>`, `<Header />`, `</div>` and `<!-- note -->`, are left out of the prompt and the name, as Codex takes them out of all but code, and again while that leaves out more, since leaving out one can make another: Codex saves `Arc<Mutex<T>>` as `Arc<Mutex>`, and both become `Arc`.

The prompt and the name are then compared as bytes, with only some of their characters kept. Whitespace, as Rust's `split_whitespace` counts it, is never kept. Of the rest, ASCII letters and every character past ASCII are kept, so curly quotes, dashes and `…` count, and ASCII digits and punctuation are not. When that leaves nothing of the prompt, ASCII digits are kept too, and when that still leaves nothing, every character but whitespace. Whatever is kept of the prompt is kept of the name. The name's end is trimmed. The name is passed over when something of it is kept and what is kept is all that is kept of the prompt, as for a prompt that ends with `…` itself, such as `1, 2, 3…`, saved whole, or, when the name ends with `…`, the start of that once the `…` is taken off, byte for byte, case and all. So in a prompt with a letter or a character past ASCII, Markdown's marks, a numbered list's number, which Markdown drops, a number Codex joins onto a word, as in ``Handle `404`s``, which it saves as `Handle 404s`, and the spaces it adds or takes out between blocks make no difference. The name is also compared with the prompt with the marker that can open each of its lines as a list item's left out, after up to three spaces and before whitespace or the line's end: up to nine digits and `.` or `)`, or `-`, `+` or `*`, with which characters are kept chosen again for the prompt seen so. It is passed over when it matches the prompt either way, so `4521 4522` matches a list of `1. 4521` and `2. 4522`, and `??? ?!?` one of `1. ???` and `2. ?!?`.

Three more comparisons catch what leaving HTML out gets wrong. The name, whole, with its HTML kept, is compared with the prompt with its HTML left out, since Codex can join code into what reads as a tag: it saves ``Fix `i<n` and `j>0` checks`` as `Fix i<n and j>0 checks`. When leaving HTML out leaves nothing of the prompt, or nothing of the name, the two are compared with their HTML kept, so `<div>`, which Codex saves for `` `<div>` ``, is passed over. And the prompt, with its backslash escapes kept, and the name, whole or cut, are compared with their open and closing tags left out once, since leaving them out again can join a `<` in text and a `>` after a tag in code into one Codex never saw: it saves ``Fix it when i<n and `Vec<T>` len > 0`` as `Fix it when i<n and Vec<T> len > 0`.

A name that ends with `…` after 58 or 59 characters, as many as Codex's cut leaves, is passed over when its ASCII letters and characters past ASCII before the `…` come in order among the prompt's, with or without others between them. The prompt is taken here as written, cut to the request and to its first 2,000 characters, with no tag, fence line or list marker left out, and again with its entities decoded, as below. Almost all that Markdown changes takes text out, such as an HTML block, a fence's language, a link's address or a reference definition, so the letters of a title Codex cut come in order in its prompt, whatever was taken out before the cut. An entity, which Codex turns into its character, adds one instead.

Last, the same comparisons, but for the one with tags left out once, are made with more copies of the prompt, each with its fence lines left out. One keeps its backslash escapes, since Codex keeps them in code, as in `` Fix the regex `\<\w+\>` ``. The others undo the escapes and make Codex's other changes only outside code, a code span or a fenced block's text, which Codex keeps as written. One decodes entities into the bytes of their characters: `&#` and up to seven digits, `&#x` and up to six hex digits, or the name of one of HTML's five, `&nbsp;`, a few quotes, dashes and marks, such as `&mdash;`, `&hellip;` and `&copy;`, or a Latin-1 letter, such as `&eacute;`, then `;`. One leaves out HTML blocks as CommonMark starts and ends them: at a line's start, after up to three spaces, `<script`, `<pre`, `<style` or `<textarea` through the line that holds its closing tag, `<!--` through `-->`, `<?` through `?>`, `<!` and a letter through `>`, `<![CDATA[` through `]]>`, and `<` or `</` and a block tag's name, such as `div` or `table`, or a line of one whole open or closing tag that does not break into a paragraph, through the next blank line. After a block quote's or a list item's marker it leaves out the rest of that line alone. One leaves out links' and images' destinations and titles, `](` to `)`, the labels of references to a definition the prompt holds, as in `[the guide][g]`, and the lines of its definitions. One leaves out a fence that could open a block, and its language, after any spaces and block quote or list item markers, as in `1. ```sh` or `> ```py`. One does all of these. And one leaves out such a fence and its language in the text of a fenced block whose fence is indented too, as in a list item, since Codex closes that block where the item ends, at a line that is not indented, and can read a later line as a new fence. Links and all of these are each left out once more, but only after a `]` that pairs with a `[` before it, since Codex keeps what follows one that does not, as in `Fix ](x) in [the docs](/docs)`.

When the name changes, the same start of the file is read again, since Codex saves the name after the prompt is written, often a poll or more later. The name can also come first, as Codex's other files are written apart from this one, so while that start holds no whole prompt, it is read again whenever the file grows within it. A name is not shown while that start holds no whole prompt, ends with a line still being written, which can be the prompt's, and is shorter than the most that is read of it, or, for that poll, when it cannot be read to compare the two. Once it is that long, the prompt is not whole in it, as below, and the name is shown.

The rule leans to passing a name over. A false match shows the folder's name in place of a name you typed that is your own prompt, while a missed one shows your prompt on the dashboard, in notifications and in the history. So a name you set that differs from the prompt only in what is left out, such as its punctuation, its spacing or, in a prompt with a letter or a character past ASCII, its numbers, is passed over too, as is one that is the prompt without HTML that Codex keeps as text, in code or written as entities, such as `Fix the overlap` for `Fix the &lt;Header&gt; overlap`, which Codex saves as `Fix the <Header> overlap`, and so is a name you set that ends in `…` after 58 or 59 characters whose letters come in order in the prompt: nothing in the files says who wrote a name. Any other name you set that, once those are left out, is only the start of what is left of the prompt and has no `…`, or differs in a letter or in case, is shown. A name Codex made from the prompt can still show, for example:

- when it is not cut with `…` and Codex takes out text that is kept here from blocks nested in a way this line-by-line reading does not follow, as from an HTML block after a block quote's or a list item's marker that runs past its first line;
- when this line-by-line reading ends or joins a paragraph or a code block where Codex does not, as at a setext heading's `===` before a definition or a lone tag, a `>` line after a `<`, or a list item's fence followed by a line that is not indented, so that the text Codex keeps differs from what is compared here, cut with `…` or not;
- when it holds a letter or a character past ASCII that Codex decoded from an entity not decoded here, such as `&hearts;`, or when the prompt has no letter, digit or character past ASCII and Codex takes out its marks, as a code span's backticks or a block quote's `>`;
- when the name is cut with `…` before anything that is kept of the prompt, as when the prompt opens with a long list of numbers and has words after it;
- when the first prompt is not whole in the first 256 KiB of the file, or 2 MiB when the `session_meta` line needed them;
- when Codex saves it before it writes any of the prompt's line, until the poll that reads that line;
- when the title was made from a later prompt, as in a session with no name that is resumed, unless it also matches the first prompt, as a title cut with `…` does when its letters come in order in the first prompt's first 2,000 characters;
- when a paginated fork, a side chat or a reverted session's newer file has its name without the prompt it was made from.

## Which sessions are listed

A session is listed while its lock exists, and otherwise for 24 hours after the last line in its file.

`source` says where a session was started. Listed: `cli` and `vscode`, the sources Codex itself treats as interactive; `exec`, for `codex exec` runs; `{"custom":"chatgpt"}`, the ChatGPT desktop app; and any other or missing source. Left out: `{"subagent":...}`, `{"internal":...}` and `mcp` (threads run for another program through `codex mcp-server` or the app-server), any thread with a `parent_thread_id`, any thread whose `thread_source` is `subagent`, `guardian_review` or `memory_consolidation`, and any thread whose first `session_meta` has `attached_thread` `true`, such as a side chat Codex's terminal app saves beside the session it came from, which Codex's own lists leave out too (at `rust-v0.171.0`: `codex-rs/protocol/src/protocol.rs:3535-3537`, `codex-rs/rollout/src/list.rs:965-968` and `:1031-1034`). Each of those belongs to a session that is already listed, or is Codex's own work.

Also left out: a session whose last turn line was imported from another agent. It is listed from the first turn Codex runs in it.

| `originator`, then `source`                | Shown as                                 |
| ------------------------------------------ | ---------------------------------------- |
| `originator` `Codex Desktop`, any `source` | Desktop app                              |
| `cli`, `exec`                              | Terminal                                 |
| `vscode`                                   | VS Code                                  |
| `{"custom":"chatgpt"}`                     | Desktop app                              |
| anything else, or none                     | A dash in the list, and no app elsewhere |

## Status

| Last turn line in the file                                       | Lock present, no lock folder, or made by a Codex before 0.155 | Lock gone |
| ---------------------------------------------------------------- | ------------------------------------------------------------- | --------- |
| `task_started`, `turn_started`                                   | Working                                                       | Finished  |
| `task_complete`, `turn_complete`, `turn_aborted`                 | Idle                                                          | Finished  |
| None yet: the file holds only `session_meta` and the like        | Idle                                                          | Finished  |
| Any other `task_` or `turn_` type, or none within the last 8 MiB | Unknown                                                       | Unknown   |

Without the opt-in hook, a Codex session is never shown as needing you. With the opt-in hook in `plugins/codex-agent-lookout/` configured in `~/.codex/hooks.json` and trusted in `/hooks`, a working session becomes Needs you (`waitingReason: "permission"`) once a `PermissionRequest` event has held for 2 seconds without `PostToolUse`, `Stop`, `PreModelRequest`, `UserPromptSubmit`, `SessionEnd` or a newer write to the session's own rollout file. The status time is when the wait began while waiting, otherwise the turn line's time, or the last line's time for a session that is finished or has not begun a turn.

## Opt-in approval-wait hook

`plugins/codex-agent-lookout/hooks/notify-agent-lookout.sh` is an opt-in POSIX `sh` script for Codex's `PermissionRequest`, `PostToolUse` and `Stop` hooks (`plugins/codex-agent-lookout/hooks/hooks.json`). It sends stdin to Agent Lookout's local Unix socket (`POST /hooks/codex-event`, `X-Agent-Lookout-Hook: codex-event`) and returns at once with empty stdout and exit 0, so Codex's own approval prompt is never held up or answered by Agent Lookout.

Agent Lookout keeps only `hook_event_name` and `session_id` (lowercased) from each event, in memory (`src/collector/adapters/codex/waits/hookWaits.ts`), and discards `tool_name`, `tool_input`, `cwd`, `turn_id` and every other field. Because Codex also runs `PermissionRequest` for commands and patches already approved for the session (`approvals.rs`), Agent Lookout waits 2 seconds with no end signal before showing Needs you. A session-approved command that runs longer than 2 seconds can still show briefly until `PostToolUse`, `Stop`, or a write to the session's own rollout file clears it.

## Known gaps

- Without the opt-in Codex hook, a session waiting for approval shows as working, because Codex does not write approval waits to its files. With the opt-in hook, a session-approved command that runs longer than 2 seconds can still show as Needs you briefly until it finishes or the rollout file moves on.
- A session whose Codex crashed in the middle of a turn shows as working until the next Codex start removes its lock.
- Finished means no Codex process has the session open. A thread the IDE extension or the desktop app has unloaded shows as finished while it is still in that app's list.
- On Codex older than 0.155 there is no lock folder. Finished cannot be told from idle, which the Sources view says, sessions leave the list 24 hours after their last line, and a session resumed while Agent Lookout runs, in a folder older than yesterday, is not found until Agent Lookout is started again.
- When an older and a newer Codex share one Codex folder, the older one's sessions are never shown as finished, and leave the list 24 hours after their last line. The Sources view says so. A session an older Codex created and a newer Codex resumed and then closed shows as idle, not finished.
- A new session appears with its first turn, because Codex creates the file then.
- Errors are not shown: Codex does not write them to the file.
- Sessions the Codex desktop app imported from another agent are not listed until Codex runs a turn in one. See below.
- On Windows, `sqlite3` is not run, so Codex desktop app sessions without a `session_index.jsonl` entry are still named after their folder. Desktop app threads whose `threads.name` column in `state_5.sqlite` is empty also fall back to their folder. See below.
- A name Codex made from the first prompt can still show, as when that prompt is not in the start of the file read for the `session_meta` line, or a name not cut with `…` was made past text that Codex takes out and the comparison keeps, such as an HTML block in a block quote. See [A title made from the first prompt](#a-title-made-from-the-first-prompt).
- What a session last said is its newest reply, whether it is a note written while working or a final answer: Codex's files do not tell them apart.
- A reply further back than the last 256 KB of the file, as after a long command's output, is not shown. Last message says it is further back than Agent Lookout reads.

## The desktop apps

Codex's source lists `{"custom":"chatgpt"}` among its interactive sources (`INTERACTIVE_SESSION_SOURCES` in `codex-rs/rollout/src/lib.rs`), so the ChatGPT desktop app's Codex threads are listed if the app writes them into the same Codex folder. That was not checked, and nothing specific to the app is read.

The Codex desktop app, at 0.160.0, was checked on 2026-10-04 by running the adapter against the folder it keeps, `~/.codex`, with no setup. Only the fields named below and the times and types of lines were looked at. No message was read.

- The app writes ordinary session files into `~/.codex/sessions` and a lock into `thread-writer-locks/` for each session it has open, so it needs nothing more than the CLI does.
- Each session's `session_meta` has `"originator":"Codex Desktop"`, `"cli_version":"0.160.0"` and `"source":"vscode"`, not `{"custom":"chatgpt"}`. `source` alone cannot tell this app from the IDE extension; `originator` can, so the adapter shows these sessions as the desktop app. `Codex Desktop` is the client name the app gives Codex's app-server (`codex-rs/app-server/README.md`, `codex-rs/otel/src/auth_storage/originator.rs`).
- The `session_meta` keys were `creator_user_id`, `creator_account_id`, `session_id`, `id`, `timestamp`, `cwd`, `runtime_workspace_roots`, `originator`, `cli_version`, `source`, `thread_source`, `model_provider`, `base_instructions`, `history_mode` and `context_window`. There was no `parent_thread_id`.
- `thread-writer-locks/` held one lock for each session the app had open, and the adapter showed exactly those sessions as idle.
- Some threads had a `thread_source` of `onboarding_checklist`, a value the adapter does not know. They are listed.
- Each turn the app ran wrote a `turn_context` line, and its turn ids were UUIDs.

### Names

The Codex desktop app (checked at 0.160.0) writes no `session_index.jsonl`, and `.codex-global-state.json` holds settings per thread rather than titles. Instead, the app writes generated and user-set titles to the `name` column of the `threads` table in `state_5.sqlite` (while `title`, `preview` and `first_user_message` fall back to the raw first prompt when no title has been set).

On macOS and Linux, the adapter reads `SELECT id, name FROM threads WHERE name IS NOT NULL AND trim(name) != ''` from `state_5.sqlite` (in Codex's folder, or in `CODEX_SQLITE_HOME` when set and `AGENT_LOOKOUT_CODEX_HOME` is not) via the system `sqlite3` binary in read-only mode (`mode=ro&immutable=1` without a non-empty `-wal`, or `mode=ro&readonly_shm=1` when both `-wal` and `-shm` are ordinary files), with `PRAGMA trusted_schema=OFF`. Entries in `session_index.jsonl` take precedence when present, and every name from either source still goes through `firstPrompt.ts`. Threads whose `name` is empty, and all desktop app sessions on Windows (where `sqlite3` is not run), fall back to their folder's name.

### Sessions imported from another agent

The app offers to import another agent's past sessions (`codex-rs/external-agent-migration/src/sessions/`). Each imported session is written as a new rollout in today's folder, with every turn it had, and each line is stamped with the time of the import. The import is also recorded in `external_agent_session_imports.json`, whose `records` carry `source_path`, `content_sha256`, `imported_thread_id`, `imported_at`, `source_modified_at`, `connector_names` and `title` (`ledger.rs`). The adapter does not read that file.

The rollout itself marks the import (`export.rs`, `rollout_items_from_messages`):

- every imported turn's `task_started` and `task_complete` lines have `turn_id` `external-import-turn-<n>`, counting from 1;
- the last turn ends with an `agent_message` whose text is `<EXTERNAL SESSION IMPORTED>`, then `token_count`, then `task_complete`;
- there is no `turn_context` line, and `session_meta` has no `creator_user_id` or `creator_account_id`.

When the source session changes, the app may append the new turns to the same thread (`append.rs`); those turns have the same kind of turn id.

The adapter uses the first of these. A session whose last turn line has an imported turn id is left out, whether or not the app has it open: it did not run in Codex, and its times are the time of the import. When Codex runs a turn in it, that turn has a UUID, and the session is listed from then on, with the time it was created in Codex, which is the time of the import. Without this rule, a desktop app that has imported another agent's history would show every imported session as one that had just finished.

## What breaks when Codex changes

| Change in Codex                                              | What the dashboard shows                                                            | Where to fix it                    |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------- | ---------------------------------- |
| A turn line is renamed                                       | Sessions whose last turn line has the new name show as Unknown                      | `src/core/mapping/codexMapping.ts` |
| The lock folder moves or is renamed                          | No session is finished, and the Sources view says there is no list of open sessions | `writerLocks.ts`                   |
| The names file is renamed or its fields change               | Sessions are named after their folder                                               | `sessionIndex.ts`                  |
| `state_5.sqlite` or its `threads.name` column changes        | Desktop app sessions are named after their folder                                   | `names/stateNames.ts`              |
| The `sessions/YYYY/MM/DD/rollout-*.jsonl` layout changes     | No sessions are found, or only those in older folders                               | `rollouts.ts`                      |
| `session_meta` moves out of the first 2 MiB or changes shape | Those sessions are left out                                                         | `rolloutFile.ts`                   |
| Live files are compressed, or written to SQLite only         | Those sessions are left out                                                         | `rollouts.ts`, `rolloutFile.ts`    |
| `CODEX_HOME` stops being the root of Codex's state           | Codex is not found, or found empty                                                  | `index.ts`                         |
| Imported turns get another kind of turn id                   | Imported sessions are listed as finished Codex sessions for a day after the import  | `src/core/mapping/codexMapping.ts` |
| The desktop app's `originator` changes                       | Its sessions show as VS Code                                                        | `src/core/mapping/codexMapping.ts` |
| `token_count` or its `last_token_usage` changes              | Tokens is a dash in every Codex session's details                                   | `rolloutFile.ts`                   |
| `input_tokens` no longer counts cached tokens                | Tokens shows less input than the context in use                                     | `rolloutFile.ts`                   |
| `cli_version` is no longer written, or changes form          | No session is finished, and the Sources view says they come from an older Codex     | `src/core/mapping/codexMapping.ts` |
| `agent_message` and assistant replies change shape           | Last message says nothing yet, or further back than Agent Lookout reads             | `lastMessages.ts`                  |
| Codex makes its title from the first prompt another way      | A name made from your first prompt shows                                            | `firstPrompt.ts`                   |

To check a new Codex version, read `codex-rs/rollout/src/policy.rs`, `writer_lock.rs`, `rollout_file_name.rs`, `session_index.rs` and `recorder.rs`, `codex-rs/protocol/src/protocol.rs` for `TokenCountEvent` and `UserMessageEvent`, `codex-rs/protocol/src/items.rs` for `UserMessageItem`, `codex-rs/tui/src/app/thread_title.rs` for `fallback_thread_title`, `codex-rs/tui/src/user_prompt.rs`, and `codex-rs/external-agent-migration/src/sessions/export.rs`, at its tag, then compare the dashboard with the sessions in Codex's own `/resume` list.
