/**
 * How a shell command is read as words, for the permission rules. Pure.
 *
 * An allow rule may answer only a command whose words are exactly what runs,
 * so `plainCommandWords` takes one plain command and nothing else: words of
 * letters, digits and a few marks that no shell gives a meaning, separated
 * by single spaces. Anything that would let the words read here differ from
 * what the shell runs makes it no plain command: a second command after `;`,
 * `&`, `|`, `&&`, `||` or a line break, a backtick, `$( )`, `$VAR` or `${ }`,
 * a redirection, a subshell, a here-document, a glob, a quote, a backslash, a
 * tab, a space at either end or two in a row, a `~` the shell turns into a
 * folder, a `{ }` it expands, a `!` or `^` it reads as history, a `#` that
 * starts a comment, an `=` that starts a word, which zsh expands, a first
 * word that sets a variable, and any letter outside plain ASCII, such as a
 * Cyrillic "е" that looks like a Latin "e". Such a command is left to the
 * person.
 *
 * A deny or an ask rule only ever holds a command back, so it is matched more
 * loosely, by `looseCommandWords` and `looselyMatches`: every command in the
 * line, split at the shell's separators, each read as its words with quotes,
 * backslashes and the `$` of `$'…'` taken out, and leading variable settings,
 * `!` and the shell's words that begin a clause, such as `then` and `do`,
 * passed over. The line is read a second time by `shellCommandWords`, with
 * its quotes, substitutions, joined lines and redirections read as the shell
 * reads them, and a command of either reading counts. The program is compared
 * by its name alone, whatever its capitals and its folder, so `RM` and
 * `/bin/rm` are `rm`; the rule's other words must follow in order, with any
 * words between them, so an option written before them does not step around
 * the rule; and a command that begins with a program that runs another, such
 * as `sudo`, `xargs` or `bash -c`, is read from each of its words. The two
 * readings of a line take `MOST_STEPS` steps at most, and the second reads
 * words as lines `MOST_READINGS_INSIDE` deep at most: a line that needs more
 * is held back when the rule's words are in it in order (`wordsInOrder`), as
 * every command either reading finds for the rule has them so. A rule
 * that matches more than it says there asks or denies more often, never
 * less. Still, it is matched by words as they are written: a command run
 * another way, through a script, an alias or a program not in
 * `COMMAND_RUNNERS`, is not caught.
 */

/**
 * The programs, and the shell's own words, whose work is to run another
 * command given in their words: `sudo rm -rf x`, `xargs rm`, `bash -c …`,
 * `time make`. An allow rule may not begin with one, since it would let
 * Claude Code run any command without asking (`permissionRules.ts`), and a
 * deny or an ask rule looks for its command in every word after one. Each is
 * written in small letters, by its name alone. The list cannot hold every
 * program that can run another: `git -c`, `npm exec`, an interpreter given a
 * file and a test runner given a test can each run anything.
 */
export const COMMAND_RUNNERS: readonly string[] = [
  // The shell's own words.
  ".",
  "builtin",
  "command",
  "coproc",
  "eval",
  "exec",
  "nocorrect",
  "noglob",
  "source",
  "time",
  // Programs that run the command after their own words.
  "arch",
  "bunx",
  "caffeinate",
  "chroot",
  "doas",
  "env",
  "flock",
  "gtimeout",
  "ionice",
  "nice",
  "nix-shell",
  "nohup",
  "npx",
  "parallel",
  "pnpx",
  "sandbox-exec",
  "script",
  "setsid",
  "stdbuf",
  "su",
  "sudo",
  "taskset",
  "timeout",
  "unbuffer",
  "uvx",
  "watch",
  "xargs",
  "xcrun",
  // Shells, which run the command they are given or a file.
  "ash",
  "bash",
  "busybox",
  "cmd",
  "csh",
  "dash",
  "fish",
  "ksh",
  "powershell",
  "pwsh",
  "sh",
  "tcsh",
  "zsh",
];

/**
 * The programs that send requests over the network, and the interpreters,
 * which run the code they are given: `curl -d @rule.json http://127.0.0.1:…`,
 * `python -m pytest`, `node build.js`. Through any of them Claude can reach
 * Agent Lookout's own API on this computer, so an allow rule may not begin
 * with one (`permissionRules.ts`): it would let Claude Code add a rule, or
 * answer its own prompt, without asking. Each is written in small letters,
 * by its name alone, and is found with a version after it too, such as
 * `python3`, `python3.12`, `perl5.34` or `tclsh8.6` (`sendsOrRunsCode`). The
 * list cannot hold every program that can: `npm test`, `make` and a test
 * runner each run a file Claude can edit, and `git -c` can run anything.
 */
export const NETWORK_CLIENTS_AND_INTERPRETERS: readonly string[] = [
  // Programs that send requests, or open a connection, to an address.
  "aria2c",
  "curl",
  "elinks",
  "ftp",
  "grpcurl",
  "http",
  "https",
  "httpx",
  "links",
  "lynx",
  "nc",
  "ncat",
  "netcat",
  "scp",
  "sftp",
  "socat",
  "ssh",
  "telnet",
  "w3m",
  "websocat",
  "wget",
  "xh",
  "xhs",
  // Interpreters, which run code given in their words or in a file.
  "awk",
  "bpython",
  "bun",
  "clj",
  "clojure",
  "dart",
  "deno",
  "elixir",
  "erl",
  "escript",
  "esno",
  "expect",
  "gawk",
  "ghci",
  "groovy",
  "guile",
  "iex",
  "ipython",
  "irb",
  "java",
  "jshell",
  "jrunscript",
  "julia",
  "kotlin",
  "lua",
  "luajit",
  "mawk",
  "nawk",
  "node",
  "nodejs",
  "ocaml",
  "osascript",
  "perl",
  "php",
  "pypy",
  "python",
  "r",
  "racket",
  "raku",
  "rakudo",
  "rscript",
  "ruby",
  "runghc",
  "runhaskell",
  "sbcl",
  "scala",
  "swift",
  "tclsh",
  "ts-node",
  "tsx",
  "vite-node",
  "wish",
  "zx",
];

/** The ending of a program on Windows, `curl.exe` or `cmd.com`, run the same from WSL. */
const WINDOWS_PROGRAM_END = /\.(?:exe|com)$/;

/** A letter, which carries a name on: `javac` is not `java`, but `java17` and `java-17` are. */
const LETTER = /[a-z]/;

/** A word as the program it names: its last part after any `/`, in small letters. */
export function programOf(word: string): string {
  return word
    .slice(word.lastIndexOf("/") + 1)
    .toLowerCase()
    .replace(WINDOWS_PROGRAM_END, "");
}

/**
 * The name among `names` a program is, or is with anything after it that
 * does not begin with a letter: a version, as in `python3.12`, `bash5` or
 * `go1.22.0`, or another ending, as in `nc.openbsd`, `ts-node-esm` or
 * `nix-shell-2.3`. It finds more than it must, `ssh-keygen` and
 * `node_exporter` among them, which is the safe side for an allow rule.
 */
function nameIn(program: string, names: Iterable<string>): string | undefined {
  let found: string | undefined;
  for (const name of names) {
    if (program === name) return name;
    // The longest name that fits wins, so `docker-compose` is not `docker`.
    const fits = program.startsWith(name) && !LETTER.test(program.charAt(name.length));
    if (fits && name.length > (found?.length ?? 0)) found = name;
  }
  return found;
}

/** Whether a word names a program that runs another command (`COMMAND_RUNNERS`). */
export function runsAnotherCommand(word: string): boolean {
  return nameIn(programOf(word), COMMAND_RUNNERS) !== undefined;
}

/**
 * Whether a word names a program that sends requests or runs code given in
 * its words (`NETWORK_CLIENTS_AND_INTERPRETERS`), by its name alone, whatever
 * its capitals, its folder and what comes after the name: `/usr/bin/Python3.12`
 * is `python`.
 */
export function sendsOrRunsCode(word: string): boolean {
  return nameIn(programOf(word), NETWORK_CLIENTS_AND_INTERPRETERS) !== undefined;
}

/**
 * The package managers and build tools whose subcommands each do something
 * different, and the subcommands among them that fetch code, or run code they
 * are pointed at: `npm exec`, `pnpm dlx`, `cargo run`, `docker run`, with the
 * aliases the tools accept, such as `bundle e`, `cargo r` and `npm innit`.
 *
 * An allow rule for one of these names its subcommand, `npm test:*`, never the
 * program alone, `npm:*` (`needsItsSubcommand`). Matched word by word, the
 * rule then answers that subcommand and no other, whatever shortened form or
 * second name the tool would also accept. A rule may not name one of the
 * subcommands listed here, and no allowed command holds one before the
 * arguments begin (`runsCodeBySubcommand`).
 */
export const SUBCOMMANDS_THAT_RUN_CODE: Readonly<Record<string, readonly string[]>> = {
  bundle: ["e", "ex", "exe", "exec"],
  bundler: ["e", "ex", "exe", "exec"],
  cargo: ["r", "run"],
  docker: ["build", "buildx", "compose", "container", "create", "exec", "run", "start"],
  "docker-compose": ["create", "exec", "run", "start", "up"],
  dotnet: ["exec", "run", "tool"],
  go: ["generate", "run", "tool"],
  nix: ["develop", "run", "shell"],
  npm: ["create", "exec", "explore", "init", "innit", "x"],
  pipx: ["run"],
  pnpm: ["create", "dlx", "exec", "x"],
  podman: ["build", "compose", "container", "create", "exec", "run", "start"],
  poetry: ["run"],
  uv: ["run", "tool"],
  yarn: ["create", "dlx", "exec", "node"],
  yarnpkg: ["create", "dlx", "exec", "node"],
};

/** The tools that take any start of a subcommand's name that is not shared, as `npm exe` for `npm exec`. */
const TAKES_A_SHORTENED_SUBCOMMAND: readonly string[] = ["npm"];

/** The tool among `SUBCOMMANDS_THAT_RUN_CODE` a word names, or undefined. */
function subcommandToolOf(word: string): string | undefined {
  return nameIn(programOf(word), Object.keys(SUBCOMMANDS_THAT_RUN_CODE));
}

/**
 * Whether an allow rule's words name one of the tools above without its
 * subcommand: the program alone, or followed by an option.
 */
export function needsItsSubcommand(words: readonly string[]): boolean {
  const [first, second] = words;
  if (first === undefined || subcommandToolOf(first) === undefined) return false;
  return second === undefined || second.startsWith("-");
}

/**
 * Whether a command's words hold one of its tool's subcommands that fetch or
 * run code, in any capitals and, for npm, in any shortened form of two
 * letters or more. Every word is looked at until the arguments begin: a `--`
 * after the subcommand, though not one before it, as npm reads `npm -- exec`
 * as `npm exec`. So an option before the subcommand, as in `npm --yes exec`,
 * does not step around it. That refuses more than it must, which is the safe
 * side for an allow rule.
 */
export function runsCodeBySubcommand(words: readonly string[]): boolean {
  const [first, ...rest] = words;
  if (first === undefined) return false;
  const tool = subcommandToolOf(first);
  if (tool === undefined) return false;
  const listed = SUBCOMMANDS_THAT_RUN_CODE[tool] ?? [];
  const shortened = TAKES_A_SHORTENED_SUBCOMMAND.includes(tool);
  let pastOptions = false;
  for (const word of rest) {
    if (word === "--") {
      if (pastOptions) return false;
      continue;
    }
    if (!word.startsWith("-")) pastOptions = true;
    const lower = word.toLowerCase();
    if (listed.includes(lower)) return true;
    if (shortened && lower.length >= 2 && listed.some((name) => name.startsWith(lower)))
      return true;
  }
  return false;
}

/**
 * The options through which a program runs another program named in them:
 * `go test -exec=./x`, `go build -toolexec`, `npm test --script-shell=./x`,
 * `npm edit lodash --editor=./x`, `git -c core.pager=./x log`,
 * `git push --exec=./x`, `git grep --open-files-in-pager=./x`,
 * `git difftool --extcmd=./x`. Written without their dashes, as an option is
 * found with one dash or two, and with or without `=` and a value. git's and
 * go's are compared in their own capitals: git's `-C`, which names a folder,
 * is not its `-c`. npm's are compared as npm hands them on (`npmName`).
 * npm's are read past the end of its options (`npmReadings`), after which it
 * hands the words to a script, as both reach an npm or a node-gyp that the
 * script runs: before the end, npm hands its options on to every program a
 * script runs, as `npm_config_` variables and the editor as `EDITOR` too, and
 * after it, npm adds the words to the script's command.
 *
 * Among npm's, `--git` names the program npm runs for each git step of
 * fetching a package from a repository, as in
 * `npm install github:owner/pkg --git=./x`, and from npm 11, `--node-gyp` the
 * script it runs for a script's `node-gyp`. Those in `NODE_GYP_OPTIONS` are
 * node-gyp's.
 */
export const OPTIONS_THAT_RUN_A_PROGRAM: Readonly<Record<string, readonly string[]>> = {
  git: [
    "c",
    "config-env",
    "exec",
    "exec-path",
    "extcmd",
    "open-files-in-pager",
    "receive-pack",
    "upload-pack",
  ],
  go: ["exec", "toolexec", "vettool"],
  npm: [
    "call",
    "devdir",
    "directory",
    "dist-url",
    "disturl",
    "editor",
    "git",
    "make",
    "msbuild-path",
    "node-gyp",
    "node-options",
    "nodedir",
    "python",
    "script-shell",
    "solution",
    "tarball",
  ],
};

/**
 * node-gyp's options among npm's. npm hands them on to node-gyp as it builds
 * a native module, in `npm install`, `npm ci` and `npm rebuild` too.
 * `--python` and `--make` name the programs node-gyp runs to configure and
 * build. `--msbuild-path` names the MSBuild it runs on Windows, as it writes
 * any option it does not know into the build's settings. `--nodedir`,
 * `--devdir`, `--tarball`, `--dist-url` and `--disturl` name where it takes
 * Node's headers from, and their `common.gypi` can run a command. It keeps
 * the headers for later builds when they come from `--tarball`, or from
 * `--dist-url` or `--disturl` when it has none for that Node version.
 * `--directory` names the module it builds, and `--solution` the Visual
 * Studio solution it builds on Windows.
 *
 * npm does not know these names. A whole name reaches node-gyp in any
 * capitals and with `_` for `-` (`npmName`), as npm hands it on as an
 * `npm_config_` variable. A start of one does not, as npm hands it on as that
 * start, such as `npm_config_noded`. So `npm install --noded=./x` and
 * `npm install --dev` reach no node-gyp option.
 * After the end of npm's options (`npmReadings`), a script that runs node-gyp
 * reads its words as node-gyp does. That takes a start of most of these
 * names, as in `npm run build -- --noded=./x`, and `-C` for `--directory`
 * (`NODE_GYP_LETTERS`).
 */
const NODE_GYP_OPTIONS: readonly string[] = [
  "devdir",
  "directory",
  "dist-url",
  "disturl",
  "make",
  "msbuild-path",
  "nodedir",
  "python",
  "solution",
  "tarball",
];

/**
 * The `no-` npm takes before an option's name, any number of times and in
 * any capitals, and after which it still takes the value of most of them:
 * `npm test --no-script-shell=./x` runs `./x`. `--no-git` npm reads as the
 * text `false`, so `npm install github:owner/pkg --no-git` runs a program
 * named `false`.
 */
const NPM_NO = /^(?:no-)+/i;

/**
 * The npm options that `no-` turns off, as their type takes only text: npm
 * reads `--no-editor` and `--no-call` as no editor and no call, and leaves a
 * value after `=` as a word of its own. So `npm run amend -- --no-edit` hands
 * git its own option, and an npm that the script runs reads it the same way.
 */
const NPM_OFF_AFTER_NO: readonly string[] = ["call", "editor"];

/**
 * An npm option's name as npm hands it on to every program a script runs, as
 * an `npm_config_` variable: in small letters, with `-` for `_`. npm itself
 * reads only its own spelling, but an npm that a script runs again reads the
 * variable, so `npm test --EDITOR=./x` and `--script_shell=./x` reach that
 * npm's editor and shell. node-gyp reads it too, so
 * `npm install --PYTHON=./x` reaches its Python.
 */
function npmName(written: string): string {
  return written.toLowerCase().replace(/_/g, "-");
}

/** The one-letter options of a program, which it takes run together too, and the one among them that runs a program. */
interface Letters {
  readonly all: string;
  readonly runs: string;
}

/**
 * npm's one-letter options, of which `-c` is `--call`, read as npm reads
 * them, before the end of its options (`npmReadings`): after any number of
 * dashes, in their own capitals, as `-C` is `--prefix`, and run together, so
 * `-dc ./x` is `--loglevel info --call ./x`, though `-cd ./x` is `--call
 * --loglevel info ./x`, which calls nothing. After the end, `-c` is a word of
 * the script's own, as in `npm run build -- -c rollup.config.js`.
 */
const NPM_LETTERS: Letters = { all: "?BCDEHLOPSacdfghlmnpqsvwy", runs: "c" };

/**
 * node-gyp's one-letter options, of which `-C` is `--directory`, read the
 * same way after the end of npm's options, where a script that runs node-gyp
 * takes them, as in `npm run build -- -C ./x` or `-jC ./x`.
 */
const NODE_GYP_LETTERS: Letters = { all: "Cj", runs: "C" };

/**
 * Whether an option's name, without its dashes, is one-letter options run
 * together, the last of them the one that runs a program, which takes the
 * value after it.
 */
function runsByLetters(name: string, letters: Letters): boolean {
  return name.endsWith(letters.runs) && [...name].every((letter) => letters.all.includes(letter));
}

/**
 * A word made only of dashes, two or more. npm's options end at it, and npm
 * hands the words after it to the script it runs.
 */
const NPM_END = /^-{2,}$/;

/**
 * The npm options that take a word made only of dashes as their value, so
 * that the word does not end npm's options. `--browser` takes it, as its
 * value can be true, false or text. After `no-`, so does each option whose
 * value can be text or something else, as in `--no-otp`. Each comes with the
 * shortest start of its name that npm 8.19.4, 10.9.4, 11.6.2 and 11.13.0 all
 * take for it, in its own capitals. So in `npm test --browser -- -c ./x`,
 * `-c` is npm's `--call`.
 */
const NPM_TAKES_DASHES: ReadonlyMap<string, string> = new Map([
  ["browser", "br"],
  ["_auth", "_"],
  ["ca", "ca"],
  ["cert", "ce"],
  ["cidr", "cid"],
  ["diff", "diff"],
  ["key", "k"],
  ["node-options", "node-o"],
  ["noproxy", "nop"],
  ["otp", "ot"],
  ["package", "package"],
  ["replace-registry-host", "rep"],
  ["script-shell", "scr"],
  ["workspace", "workspace"],
]);

/**
 * The same for options and starts that only some of those npm versions take.
 * After one, a word of dashes may or may not end npm's options.
 */
const NPM_MAY_TAKE_DASHES: ReadonlyMap<string, string> = new Map([
  ["ci-name", "ci-"],
  ["cidr", "ci"],
  ["cpu", "cp"],
  ["libc", "lib"],
  ["name", "na"],
  ["node-options", "nod"],
  ["orgs", "orgs"],
  ["os", "os"],
  ["packages", "packages"],
  ["password", "pas"],
  ["scopes", "scopes"],
  ["token-description", "to"],
]);

/**
 * Whether npm takes a word made only of dashes as the value of the option
 * `head` names, or `maybe` when the npm versions differ.
 */
function takesDashes(head: string): "yes" | "no" | "maybe" {
  const bare = head.replace(/^-+/, "");
  const name = bare.replace(NPM_NO, "");
  const takes = (starts: ReadonlyMap<string, string>) =>
    [...starts].some(
      ([option, start]) =>
        (name !== bare || option === "browser") &&
        name.startsWith(start) &&
        option.startsWith(name),
    );
  if (takes(NPM_TAKES_DASHES)) return "yes";
  return takes(NPM_MAY_TAKE_DASHES) ? "maybe" : "no";
}

/** npm reads the word as a new option or argument. */
const FRESH = "fresh";

/** The word is the script's, after the end of npm's options. */
const SCRIPT = "script";

/** Whether npm reads a word as an option: a dash and more after it. */
function isOption(word: string): boolean {
  return word.length > 1 && word.startsWith("-");
}

/**
 * The states in which npm may read the word after `word`, when it reads
 * `word` in `state`. A state is `FRESH`, `SCRIPT`, or the option before the
 * word, which starts with a dash and may take the word as its value. When it
 * takes none, npm reads the word fresh. npm reads `--x=v` as `--x` and then
 * `v`, which `--x` may take, so each `=` is one more step of the loop.
 */
function nextStates(state: string, word: string): string[] {
  const states: string[] = [];
  let at = state;
  let rest = word;
  for (;;) {
    if (at === SCRIPT) return [...states, SCRIPT];
    if (at !== FRESH) {
      if (NPM_END.test(rest)) {
        const takes = takesDashes(at);
        const after = takes === "yes" ? [FRESH] : takes === "no" ? [SCRIPT] : [FRESH, SCRIPT];
        return [...states, ...after];
      }
      if (!isOption(rest)) return [...states, FRESH];
      // The option may take no value, and npm reads the word fresh, as below.
      states.push(FRESH);
    }
    if (NPM_END.test(rest)) return [...states, SCRIPT];
    if (!isOption(rest)) return [...states, FRESH];
    const equals = rest.indexOf("=");
    if (equals === -1) return [...states, rest];
    at = rest.slice(0, equals);
    rest = rest.slice(equals + 1);
  }
}

/**
 * The options npm may read in `word`, each written up to its `=`: the word's
 * own, and each value after an `=` in it that is an option. npm reads `--x=v`
 * as `--x` and then `v`, and reads `v` again as a word of its own when `--x`
 * takes no value, such as `--yes`, or takes text and `v` starts with a dash,
 * such as `--tag`. So `npm test --yes=-c ./x` is `--call ./x`, and
 * `npm install --tag=--python=./x` sets node-gyp's Python. node-gyp reads its
 * own words the same way after the end of npm's options. Each such value
 * counts, which refuses more than it must where the option keeps it, as one
 * npm does not know does, such as `--mode=--dev`.
 */
function npmOptionsIn(word: string): string[] {
  const [head = "", ...values] = word.split("=");
  const options = [head];
  if (!isOption(word)) return options;
  for (const [index, value] of values.entries()) {
    // A value runs to the end of the word, so a `-` with an `=` after it is an option.
    if (!value.startsWith("-") || (value === "-" && index === values.length - 1)) break;
    options.push(value);
  }
  return options;
}

/** How npm may read a word: as its own option or argument, as the script's, or either. */
interface NpmReading {
  readonly npm: boolean;
  readonly script: boolean;
}

/**
 * How npm may read each of the words after `npm`, as its parser finds the end
 * of its options. They end at a word made only of dashes (`NPM_END`), such as
 * `--` or `---`, and at an option whose value after its first `=` is one,
 * such as `--x=--`, unless the option before takes it (`takesDashes`).
 *
 * Whether an option takes a next word that starts with a dash depends on its
 * type. `--registry --x=--` takes `--x=--` as the registry, and `--yes=--x=--`
 * reads `--x=--` as an option of its own. Where it depends, both readings
 * count, which refuses more than it must.
 */
function npmReadings(words: readonly string[]): NpmReading[] {
  let states: ReadonlySet<string> = new Set([FRESH]);
  return words.map((word) => {
    const reading = {
      npm: [...states].some((state) => state !== SCRIPT),
      script: states.has(SCRIPT),
    };
    states = new Set([...states].flatMap((state) => nextStates(state, word)));
    return reading;
  });
}

/**
 * What in a word of a go command names a program its linker runs: the
 * linker, in `-ldflags=-extld=./x`, `-ldflags all=-extld=./x` or with
 * `-extldflags`, and the archiver of `-buildmode=c-archive`, in
 * `-ldflags=-extar=./x`.
 */
const GO_LINKER: readonly string[] = ["-extld", "-extar"];

/**
 * The programs that take any start of a long option's name that no other
 * option shares, as `git fetch --upload-pac` for `--upload-pack`, and how
 * they take it: git after two dashes only, from one letter, since its
 * `ls-files -co` is two short options; npm after one dash or two, from two
 * letters. Any start counts, shared or not, which refuses more than it must.
 */
const TAKES_A_SHORTENED_OPTION: Readonly<Record<string, { dashes: number; letters: number }>> = {
  git: { dashes: 2, letters: 1 },
  npm: { dashes: 1, letters: 2 },
};

/**
 * The one-letter options through which a git subcommand runs a program, which
 * git takes attached to their value or after other letters too: `git clone -u
 * ./x`, `git clone -qc core.sshCommand=./x`, `git rebase -x./x`, `git difftool
 * -yx ./x`, `git grep -O./x`, and `git instaweb -ld ./x` for its web server,
 * `-b` for its browser and `-m` for the folder its web server loads modules
 * from. Each is read after its subcommand only, as `git push -u`, `git add -u`
 * and `git branch -d` are ordinary, and in its own capitals, as `git grep -o`
 * is. A letter counts anywhere in a word of one dash, in a value attached to
 * another letter too, as in `git clone -bcut`, which refuses more than it must.
 */
const GIT_LETTERS_THAT_RUN_A_PROGRAM: ReadonlyMap<string, string> = new Map([
  ["clone", "cu"],
  ["difftool", "x"],
  ["grep", "O"],
  ["instaweb", "bdm"],
  ["rebase", "x"],
]);

/**
 * The long options through which a git subcommand runs a program, read after
 * that subcommand only, as `git commit --template` names the message to start
 * from and `git merge --commit` is ordinary:
 *
 * - `git clone --template` and `git init --template`, and `git init-db`'s,
 *   which is git init by its older name, name a folder that git copies into
 *   the new repository, its hooks and settings with it, and those hooks run
 *   during the clone and at each git command there after.
 * - `git filter-branch`'s `--setup` and its seven filters that take a command
 *   are shell code it runs once before it begins, and for each commit or tag.
 *   Its eighth, `--subdirectory-filter`, names a folder.
 * - `git daemon --access-hook` is run before each request it serves.
 * - `git instaweb --httpd` is the web server it starts, `--browser` the
 *   browser it opens the page in, and `--module-path` the folder from which
 *   Apache, when git's settings choose it, loads its modules.
 *
 * Each is found whole or shortened, as git takes most options
 * (`TAKES_A_SHORTENED_OPTION`). filter-branch and daemon take only the whole
 * name, so a start of one refuses more than it must.
 */
const GIT_OPTIONS_THAT_RUN_A_PROGRAM: ReadonlyMap<string, readonly string[]> = new Map([
  ["clone", ["template"]],
  ["daemon", ["access-hook"]],
  [
    "filter-branch",
    [
      "commit-filter",
      "env-filter",
      "index-filter",
      "msg-filter",
      "parent-filter",
      "setup",
      "tag-name-filter",
      "tree-filter",
    ],
  ],
  ["init", ["template"]],
  ["init-db", ["template"]],
  ["instaweb", ["browser", "httpd", "module-path"]],
]);

/** The git subcommand whose options are read by Perl's rules, not git's (`SEND_EMAIL_COMMANDS`). */
const SEND_EMAIL = "send-email";

/**
 * git send-email's options that run the command given to them, each with the
 * shortest start of its name that git takes for it: `--sendmail-cmd`,
 * `--to-cmd`, `--cc-cmd` and `--header-cmd`. send-email is a Perl script,
 * which reads a long name after `--`, `-` or `+`, in any capitals, and any
 * start of it that no other option shares, so `+SENDM=./x` is
 * `--sendmail-cmd`. A shorter start is another option, as `--to` and `--cc`
 * are, which name addresses, or one git passes on to `git format-patch`,
 * which refuses it.
 */
const SEND_EMAIL_COMMANDS: ReadonlyMap<string, string> = new Map([
  ["cc-cmd", "cc-cm"],
  ["header-cmd", "he"],
  ["sendmail-cmd", "sendm"],
  ["to-cmd", "to-cm"],
]);

/**
 * git send-email's `-h`, which asks for help, and which git passes on with a
 * value, as in `--h=./x`, to be read as a start of `--header-cmd`.
 */
const SEND_EMAIL_HELP = "h";

/**
 * git send-email's mail server, which it runs as its mail program when it is
 * a program's path (`PROGRAM_PATH`), as in `--smtp-server=/usr/sbin/sendmail`,
 * and otherwise reaches over the network. git takes it by its whole name
 * only, as any start of it is a start of `--smtp-server-port` too.
 */
const SEND_EMAIL_SERVER = "smtp-server";

/** A path git send-email runs as a program: from `/`, or from a drive letter, as Git for Windows reads `C:x.exe`. */
const PROGRAM_PATH = /^(?:\/|[A-Za-z]:)/;

/** What begins a long option of git send-email: dashes or a `+`. */
const SEND_EMAIL_START = /^(?:-+|\+)/;

/**
 * Whether the word at `index` is one of git send-email's options that run a
 * command (`SEND_EMAIL_COMMANDS`), its `-h` with a value (`SEND_EMAIL_HELP`),
 * or its server named by a program's path (`SEND_EMAIL_SERVER`), after `=`
 * or as the next word. git takes `--identity`, its value and `--no-identity`
 * out of the words before it pairs an option with the word after it, so when
 * that word is an option, any later word that is a program's path counts,
 * which refuses more than it must.
 */
function sendEmailRunsAt(words: readonly string[], index: number): boolean {
  const word = words[index] ?? "";
  if (!SEND_EMAIL_START.test(word)) return false;
  const [written = "", ...value] = word.replace(SEND_EMAIL_START, "").split("=");
  const name = written.toLowerCase();
  for (const [option, shortest] of SEND_EMAIL_COMMANDS) {
    if (name.startsWith(shortest) && option.startsWith(name)) return true;
  }
  if (name === SEND_EMAIL_HELP) return value.length > 0;
  if (name !== SEND_EMAIL_SERVER) return false;
  if (value.length > 0) return PROGRAM_PATH.test(value.join("="));
  const next = words[index + 1];
  if (next !== undefined && !SEND_EMAIL_START.test(next)) return PROGRAM_PATH.test(next);
  return words.slice(index + 1).some((later) => PROGRAM_PATH.test(later));
}

/**
 * Whether a command's words hold an option through which its program runs
 * another, whole or shortened as the program takes it.
 *
 * npm's are found as npm hands the name on (`npmName`), after any `no-` too
 * (`NPM_NO`) but for the options `no-` turns off (`NPM_OFF_AFTER_NO`).
 * node-gyp's count only whole before the end of npm's options, and shortened
 * after it (`npmReadings`). npm's `-c` counts before the end and node-gyp's
 * `-C` after it, alone or last among other letters (`runsByLetters`). A word
 * npm may read either way counts both ways. Each option npm may read again
 * from the value after an `=` (`npmOptionsIn`) counts as its word does. A
 * word made only of dashes is never an option, as its name is empty.
 *
 * git send-email's are read as Perl reads them (`sendEmailRunsAt`). For go, a
 * word that names a program its linker runs counts (`GO_LINKER`). A git
 * subcommand is found wherever its word is, in any capitals, and in a program
 * named for it, such as `git-clone`, which refuses more than it must.
 */
export function runsAProgramByOption(words: readonly string[]): boolean {
  const [first, ...rest] = words;
  if (first === undefined) return false;
  const named = programOf(first);
  const program = nameIn(named, Object.keys(OPTIONS_THAT_RUN_A_PROGRAM));
  if (program === undefined) return false;
  let options = OPTIONS_THAT_RUN_A_PROGRAM[program] ?? [];
  const shortened = TAKES_A_SHORTENED_OPTION[program];
  // What the git subcommands named so far bring: their letters, their long options and send-email's.
  let letters = "";
  let sendEmail = false;
  const reach = (word: string) => {
    if (program !== "git") return;
    const subcommand = word.toLowerCase();
    letters += GIT_LETTERS_THAT_RUN_A_PROGRAM.get(subcommand) ?? "";
    const long = GIT_OPTIONS_THAT_RUN_A_PROGRAM.get(subcommand);
    if (long !== undefined) options = [...options, ...long];
    sendEmail ||= subcommand === SEND_EMAIL;
  };
  reach(named.replace(/^git-/, ""));
  // Which words npm may read as its own, and which as the script's.
  const readings = program === "npm" ? npmReadings(rest) : [];
  return rest.some((word, index) => {
    reach(word);
    if (program === "go" && GO_LINKER.some((flag) => word.includes(flag))) return true;
    if (sendEmail && sendEmailRunsAt(rest, index)) return true;
    const { npm: byNpm, script: byScript } = readings[index] ?? { npm: true, script: false };
    // npm reads again a value after `=` that is an option (`npmOptionsIn`).
    const parts = program === "npm" ? npmOptionsIn(word) : [word];
    return parts.some((part) => {
      if (!part.startsWith("-")) return false;
      const bare = part.replace(/^-+/, "");
      const dashes = part.length - bare.length;
      if (dashes === 1 && [...letters].some((letter) => bare.includes(letter))) return true;
      const [written = ""] = bare.split("=");
      if (
        program === "npm" &&
        ((byNpm && runsByLetters(written, NPM_LETTERS)) ||
          (byScript && runsByLetters(written, NODE_GYP_LETTERS)))
      )
        return true;
      const plain = program === "npm" ? npmName(written) : written;
      const name = program === "npm" ? plain.replace(NPM_NO, "") : plain;
      const isFor = (option: string) =>
        option === name ||
        (shortened !== undefined &&
          dashes >= shortened.dashes &&
          name.length >= shortened.letters &&
          option.startsWith(name) &&
          (byScript || !NODE_GYP_OPTIONS.includes(option)));
      const found =
        name === plain ? options : options.filter((option) => !NPM_OFF_AFTER_NO.includes(option));
      return found.some(isFor);
    });
  });
}

/** Agent Lookout's own folder, as any word that names it holds it. */
const OWN_FOLDER_NAME = ".agent-lookout";

/** Whether any word names Agent Lookout's own folder, in any capitals. */
export function namesOwnFolder(words: readonly string[]): boolean {
  return words.some((word) => word.toLowerCase().includes(OWN_FOLDER_NAME));
}

/**
 * The folders under which a path reaches any other folder by another way than
 * its names, so that no `..` in it can be read: on a Mac, `/.vol`, by number,
 * `/.nofollow`, `/.resolve`, and `/System/Volumes`, whose `Data` has every
 * folder of the disk a second time, and on Linux `/proc`, through the `cwd` or
 * `root` of a process.
 */
const WAYS_AROUND: readonly string[] = [
  "/.vol",
  "/.nofollow",
  "/.resolve",
  "/proc",
  "/system/volumes",
];

/** The second name a Mac has for a folder of its disk, before the name it goes by. */
const DATA_VOLUME = /^\/system\/volumes\/data(?=\/|$)/;

/** The marks in a word that a path can come after: `--directory=…`, `host:…`, `a,b`. */
const MARKS = "=:,@+%";

const A_MARK = new RegExp(`[${MARKS}]`);

/** An option's letters, or a mark kept in a part of a word, and straight after them the start of a path. */
const ATTACHED_PATH = new RegExp(`(?:^-[^/.${MARKS}]*|[${MARKS}])([/.].*)$`);

/** The first name of a part of a word, which may only be the end of one begun before the mark. */
const FIRST_NAME = /^(?!\.\.(?:\/|$))[^/]+/;

/** The letters an old `tar` takes as options with no `-`, as in `tar xfC a.tar src`. */
const TAR_LETTERS = /^\w*C\w*$/;

/** A path made plain: how many folders it steps back, then the names it goes down by. */
interface Steps {
  back: number;
  names: string[];
  /** Whether, read from `/`, it goes through one of `WAYS_AROUND`. */
  around: boolean;
}

function stepsOf(path: string): Steps {
  const names: string[] = [];
  let back = 0;
  let around = false;
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") names.push(part);
    else if (names.pop() === undefined) back += 1;
    if (names.length <= 2) around ||= WAYS_AROUND.includes(`/${names.join("/")}`);
  }
  return { back, names, around };
}

/**
 * A path written in a word, made plain from its words alone, with no disk:
 * in small letters and one form of each accent, as a Mac's disk compares
 * names, with `//` and `/./` as `/`, `..` stepping back a folder, and no `/`
 * at the end. Of a word that does not begin with `/`, only the letters change.
 */
export function plainPath(word: string): string {
  const lower = word.normalize().toLowerCase();
  return lower.startsWith("/") ? `/${stepsOf(lower).names.join("/")}` : lower;
}

/** A folder's or a file's own path made plain, by the name it goes by on a Mac's disk. */
function placeOf(path: string): string {
  return plainPath(path).replace(DATA_VOLUME, "") || "/";
}

/** Every folder above a path, up to `/`: `/a/b/c` gives `/a/b`, `/a` and `/`. */
function foldersAbove(file: string): string[] {
  const folders: string[] = [];
  let at = file;
  while (at !== "/" && at !== "") {
    at = at.slice(0, at.lastIndexOf("/")) || "/";
    folders.push(at);
  }
  return folders;
}

/** Agent Lookout's own files, by their paths, with the ways around and every folder above any of them. */
function placesToKeep(own: readonly string[]): Set<string> {
  return new Set([...own, ...WAYS_AROUND].flatMap((file) => [file, ...foldersAbove(file)]));
}

function ownPlaces(ownPaths: readonly string[]): string[] {
  return ownPaths.filter((name) => name.startsWith("/")).map(placeOf);
}

/**
 * Whether any word names Agent Lookout's own files, or a folder that holds
 * them: a word with `.agent-lookout` in it, in any capitals; a path that is
 * the settings file, the socket, or any folder above them, up to your home
 * folder and `/`, written with `..`, `//` or `/./` as well, as a word of its
 * own, after a mark such as the `=` of `--directory=…`, or attached to an
 * option, as in `-C…`; the settings file's own name where a setting put it
 * outside `.agent-lookout`, at the end of a path or attached to an option; and
 * any path through one of `WAYS_AROUND`. A command that names them could change
 * the rules or answer prompts, through the file or by writing into a folder
 * above it, so an allow rule never answers it. An option that is no path can
 * read as one, as `-d/` in `cut -d/` does, which refuses more than it must. A
 * link is followed by the program, not here.
 *
 * With the session's folder known, a path that climbs is read too. The folder
 * it is read from is not known: an option before it can go down a folder or
 * up one, and the command may run in a folder under the session's, from where
 * the same steps back reach less far up. So it is read with every number of
 * steps back, from the session's folder and from each whole path an option
 * names, up to its own and those the other options climb together, and is
 * refused where it stops at, or goes on to name, one of their folders, or
 * where it reaches `/` and goes on through one of `WAYS_AROUND`:
 * `-C src -C ../../../../example` is `/Users/example` with three of its four.
 */
export function namesOwnFiles(
  words: readonly string[],
  ownPaths: readonly string[] = [],
  folder?: string,
): boolean {
  if (namesOwnFolder(words)) return true;
  const own = ownPlaces(ownPaths);
  const kept = placesToKeep(own);
  const ownNames = own
    .filter((name) => !name.includes(OWN_FOLDER_NAME))
    .map((name) => name.slice(name.lastIndexOf("/") + 1));
  const tar = TAR_LETTERS.test(words[1] ?? "");

  /** The same, with each word read in the parts these marks make of it. */
  const readWith = (marks: string): boolean => {
    const between = new RegExp(`[${marks}]`);
    const from = folder?.startsWith("/") ? [placeOf(folder)] : [];
    const climbing: Steps[] = [];
    /** How many folders the options climb, all together. */
    let climbs = 0;
    for (const [index, whole] of words.entries()) {
      const word = whole.toLowerCase();
      const ofOption =
        tar || word.startsWith("-") || words[index - 1]?.startsWith("-") || A_MARK.test(word);
      let carried = false;
      for (const part of word.split(between)) {
        const last = stepsOf(part).names.at(-1) ?? "";
        if (ownNames.some((name) => last === name || (last[0] === "-" && last.endsWith(name)))) {
          return true;
        }
        // A path can go on past a mark in one of its names, which is counted before the mark.
        const paths = [carried ? part.replace(FIRST_NAME, ".") : part];
        carried ||= part.includes("..");
        const attached = ATTACHED_PATH.exec(part)?.[1];
        if (attached !== undefined) paths.push(attached);
        let most = 0;
        for (const path of paths) {
          const steps = stepsOf(path);
          if (path.startsWith("/")) {
            const at = `/${steps.names.join("/")}`;
            if (steps.around || kept.has(at)) return true;
            if (ofOption) from.push(at);
            carried = true;
          } else if (steps.back > 0) {
            const climb = ofOption ? Math.max(0, steps.back - steps.names.length) : 0;
            most = Math.max(most, climb);
            // Its own climb is in the sum of them all.
            climbing.push({ ...steps, back: steps.back - climb });
          }
        }
        climbs += most;
      }
    }
    /** The fewest folders back from one of these to each of the folders above. */
    const levels = new Map<string, number>();
    for (const base of from) {
      for (const [index, at] of foldersAbove(base).entries()) {
        if (kept.has(at)) levels.set(at, Math.min(index + 1, levels.get(at) ?? Infinity));
      }
    }
    return climbing.some(({ back, names: [first], around }) =>
      [...levels].some(
        ([at, level]) =>
          level <= back + climbs &&
          (first === undefined ||
            kept.has(`${at === "/" ? "" : at}/${first}`) ||
            // It steps back again, from wherever the way around leads.
            (around && at === "/")),
      ),
    );
  };
  // Where one of their own paths holds a mark, a word is read with that mark as a letter too.
  const others = [...MARKS].filter((mark) => !own.some((name) => name.includes(mark)));
  return [...new Set([MARKS, others.join("")])].some(readWith);
}

/**
 * Whether a session's folder is one of Agent Lookout's own folders or one
 * above them, such as your home folder: from there a command can reach the
 * settings file by a path that names nothing of it, `.agent-lookout/…` aside,
 * so an allow rule answers no command of a session there.
 */
export function folderReachesOwnFiles(folder: string, ownPaths: readonly string[] = []): boolean {
  return placesToKeep(ownPlaces(ownPaths)).has(placeOf(folder));
}

/** A character a word of a plain command may hold: nothing any shell gives a meaning to. */
const PLAIN_WORD = /^[A-Za-z0-9_\-.,/:=+@%]+$/;

/** A word that sets a variable for the command after it, `NAME=value` or `NAME+=value`. */
export const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*\+?=/;

/**
 * The words of one plain command, as they run, or null when the command is
 * anything more: see the top of this file.
 */
export function plainCommandWords(command: string): string[] | null {
  if (command === "") return null;
  const words = command.split(" ");
  for (const word of words) {
    // Empty is a space at either end, or two in a row.
    if (word === "" || !PLAIN_WORD.test(word)) return null;
    // zsh expands `=word` to the path of the program `word`.
    if (word.startsWith("=")) return null;
  }
  // `NAME=value command` and `NAME+=value command` run the command with another environment.
  if (ASSIGNMENT.test(words[0] as string)) return null;
  return words;
}

/**
 * The most steps the two readings of a line for a deny or an ask rule take,
 * together, with every word read again as a line and the zsh reading. Each
 * character a loop stops at costs `STEPS_AT_A_STOP`, each character copied
 * into a word costs one, and one more for the copy of it kept to be read
 * again as a line, and each passed over in looking for the end of a quote, a
 * comment or a line costs one, so the count grows with the time and the
 * memory the readings take, and the most it allows is well under a second
 * and some tens of megabytes. The first reading costs a stop's steps for
 * each character of the line, as its splitting takes about as long, so a
 * line of more than 250,000 characters is held back by its words alone. A
 * line of 4,000 characters, as many as the dashboard shows, takes less than
 * half of them in each of the slowest shapes known. One that nests
 * `bash -c "…"` many deep, each level read both as bash and as zsh reads it,
 * can take twice the steps at each depth, and is then held back by its
 * words.
 */
export const MOST_STEPS = 16_000_000;

/** The steps a character costs where a loop of a reading stops at it, against one for a character copied. */
const STEPS_AT_A_STOP = 64;

/**
 * The steps it costs to keep where a `]` in arithmetic that zsh reads takes
 * its count of `[` lower than before, for the part it is in (`ZshPart`): as
 * many as the bytes it takes, so the most the budget allows holds some tens
 * of megabytes.
 */
const STEPS_TO_KEEP_A_COUNT = 8;

/** The steps the readings of one line have left. */
export interface ReadingBudget {
  left: number;
}

/** A budget of `MOST_STEPS`, for the readings of one line. */
export function readingBudget(): ReadingBudget {
  return { left: MOST_STEPS };
}

/**
 * Thrown when a reading would take more steps than its budget has left, or
 * would read a word as a line deeper than `MOST_READINGS_INSIDE`.
 */
export class TooLongToRead extends Error {
  constructor() {
    super(
      `The line takes more than ${MOST_STEPS} steps, or more readings inside one another, to read.`,
    );
    this.name = "TooLongToRead";
  }
}

/** Takes `steps` from the budget, and throws `TooLongToRead` when that is more than it has left. */
function spend(budget: ReadingBudget, steps: number): void {
  budget.left -= steps;
  if (budget.left < 0) throw new TooLongToRead();
}

/**
 * The marks either reading can take out of a word: quotes, backslashes, the
 * `$` of `$'…'` and `$"…"`, and a line break that a backslash joins to the
 * next. Neither puts anything into a word that is not in the line, but for
 * the `$()` that stands for a substitution read already (`READ_ALREADY`).
 */
const MARKS_TAKEN_OUT = /['"\\$\n]/g;

/**
 * Decodes one backslash escape inside ANSI-C quotes (`$'…'`), where `at`
 * points just past the backslash, up to `limit`. Uses `charCodeAt` so no
 * single-character strings are allocated over long non-ASCII runs.
 */
function decodeAnsiEscape(
  command: string,
  at: number,
  limit: number,
): { text: string; next: number } {
  if (at >= limit) return { text: "\\", next: at };
  const code = command.charCodeAt(at);
  switch (code) {
    case 97: // a
      return { text: "\x07", next: at + 1 };
    case 98: // b
      return { text: "\b", next: at + 1 };
    case 69: // E
    case 101: // e
      return { text: "\x1b", next: at + 1 };
    case 102: // f
      return { text: "\f", next: at + 1 };
    case 110: // n
      return { text: "\n", next: at + 1 };
    case 114: // r
      return { text: "\r", next: at + 1 };
    case 116: // t
      return { text: "\t", next: at + 1 };
    case 118: // v
      return { text: "\v", next: at + 1 };
    case 92: // \
      return { text: "\\", next: at + 1 };
    case 39: // '
      return { text: "'", next: at + 1 };
    case 34: // "
      return { text: '"', next: at + 1 };
    case 63: // ?
      return { text: "?", next: at + 1 };
    case 120: // xHH
    case 117: // uHHHH
    case 85: {
      // UHHHHHHHH
      const maxDigits = code === 120 ? 2 : code === 117 ? 4 : 8;
      let end = at + 1;
      while (end < limit && end - (at + 1) < maxDigits && isHexCode(command.charCodeAt(end))) {
        end += 1;
      }
      if (end === at + 1) return { text: command.slice(at - 1, at + 1), next: at + 1 };
      const value = Number.parseInt(command.slice(at + 1, end), 16);
      if (code === 120) return { text: String.fromCharCode(value), next: end };
      if (value <= 0x10ffff) return { text: String.fromCodePoint(value), next: end };
      return { text: command.slice(at - 1, end), next: end };
    }
    case 99: {
      // cX
      if (at + 1 >= limit) return { text: command.slice(at - 1, at + 1), next: at + 1 };
      const ctrl = command.charCodeAt(at + 1);
      const ch = ctrl === 63 ? "\x7f" : String.fromCharCode(ctrl & 0x1f);
      return { text: ch, next: at + 2 };
    }
    default: {
      if (code >= 48 && code <= 55) {
        // 1 to 3 octal digits.
        let end = at + 1;
        while (end < limit && end - at < 3) {
          const digit = command.charCodeAt(end);
          if (digit < 48 || digit > 55) break;
          end += 1;
        }
        const value = Number.parseInt(command.slice(at, end), 8) & 0xff;
        return { text: String.fromCharCode(value), next: end };
      }
      return { text: command.slice(at - 1, at + 1), next: at + 1 };
    }
  }
}

function isHexCode(code: number): boolean {
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102);
}

function isVarStart(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isVarChar(code: number): boolean {
  return isVarStart(code) || (code >= 48 && code <= 57);
}

function isSpecialParam(code: number): boolean {
  return (code >= 48 && code <= 57) || code === 64 || code === 42 || code === 33;
}

/**
 * Strips inline shell expansions that can expand to nothing (`${…}`, `$(…)`,
 * `$[…]`, backticks, brace expansions `{…, …}`, `$1`..`$9`, `$@`, `$*`, `$!`,
 * `$VAR`) and optionally decodes `$'…'` ANSI-C quotes, in bounded O(n) steps.
 */
function stripExpansions(word: string, decodeAnsi = false): string {
  if (!word.includes("$") && !word.includes("`") && !word.includes("{")) return word;
  const parts: string[] = [];
  let at = 0;
  let from = 0;
  let steps = word.length * 2;
  while (at < word.length && steps > 0) {
    steps -= 1;
    const code = word.charCodeAt(at);
    const nextCode = at + 1 < word.length ? word.charCodeAt(at + 1) : -1;
    if (decodeAnsi && code === 36 && nextCode === 39) {
      parts.push(word.slice(from, at));
      at += 2;
      let seg = at;
      while (at < word.length && steps > 0) {
        steps -= 1;
        const c = word.charCodeAt(at);
        if (c === 39) break;
        if (c === 92) {
          parts.push(word.slice(seg, at));
          const decoded = decodeAnsiEscape(word, at + 1, word.length);
          parts.push(decoded.text);
          at = decoded.next;
          seg = at;
          continue;
        }
        at += 1;
      }
      parts.push(word.slice(seg, at));
      if (at < word.length) at += 1;
      from = at;
      continue;
    }
    if (code === 36 && (nextCode === 123 || nextCode === 40 || nextCode === 91)) {
      const closeCode = nextCode === 123 ? 125 : nextCode === 40 ? 41 : 93;
      let depth = 1;
      let to = at + 2;
      while (to < word.length && depth > 0 && steps > 0) {
        steps -= 1;
        const c = word.charCodeAt(to);
        if (c === 92) to += 2;
        else {
          if (c === nextCode) depth += 1;
          else if (c === closeCode) depth -= 1;
          to += 1;
        }
      }
      if (depth === 0) {
        parts.push(word.slice(from, at));
        at = to;
        from = to;
        continue;
      }
    } else if (code === 96) {
      let to = at + 1;
      while (to < word.length && word.charCodeAt(to) !== 96 && steps > 0) {
        steps -= 1;
        to += word.charCodeAt(to) === 92 ? 2 : 1;
      }
      if (to < word.length && word.charCodeAt(to) === 96) {
        parts.push(word.slice(from, at));
        at = to + 1;
        from = at;
        continue;
      }
    } else if (code === 36 && nextCode !== -1) {
      if (isSpecialParam(nextCode)) {
        parts.push(word.slice(from, at));
        at += 2;
        from = at;
        continue;
      }
      if (isVarStart(nextCode)) {
        let to = at + 2;
        while (to < word.length && isVarChar(word.charCodeAt(to))) to += 1;
        parts.push(word.slice(from, at));
        at = to;
        from = to;
        continue;
      }
    } else if (code === 123) {
      const close = word.indexOf("}", at + 1);
      if (close !== -1 && word.indexOf(",", at + 1) !== -1 && word.indexOf(",", at + 1) < close) {
        parts.push(word.slice(from, at));
        at = close + 1;
        from = at;
        continue;
      }
    }
    at += 1;
  }
  if (parts.length === 0) return word;
  parts.push(word.slice(from));
  return parts.join("");
}

/** A line as `wordsInOrder` reads it: with every mark of `MARKS_TAKEN_OUT` taken out, and in small letters. */
export function unmarkedLine(command: string): string {
  return command.replace(MARKS_TAKEN_OUT, "").toLowerCase();
}

/**
 * `unmarkedLine` after decoding `$'…'` ANSI-C escapes and stripping inline
 * expansions that can expand to nothing, so `g${X}it push` and `$'\x67it' push`
 * still pass the fast pre-filter in `ruleDecision.ts`.
 */
export function strippedUnmarkedLine(command: string): string {
  if (
    !command.includes("${") &&
    !command.includes("$(") &&
    !command.includes("$[") &&
    !command.includes("$'") &&
    !command.includes("`") &&
    !command.includes("{")
  ) {
    return "";
  }
  return unmarkedLine(stripExpansions(command, true));
}

/**
 * Whether a rule's words are in a line, made `unmarkedLine`, in order: the
 * name of its program, as `programOf` reads it, then each of its other
 * words, each after the one before it, anywhere in the text, inside other
 * words too, in any capitals, with the same marks taken out of them. Every
 * command either reading finds for the rule has its words so: each word of a
 * command is a stretch of the line with some of those marks taken out, after
 * the word before it, and a rule's words hold no `$`, `(` or `)` to be found
 * in a `$()` that stands for a substitution. So a line without them is held
 * back by neither reading, and one that has them is held back when it is
 * too long to read (`MOST_STEPS`), which holds back more than the readings
 * would, never less.
 */
export function wordsInOrder(rule: RuleCommand, unmarked: string): boolean {
  const [program = "", ...rest] = rule.words;
  let at = 0;
  for (const word of [programOf(program), ...rest]) {
    const wanted = unmarkedLine(word);
    const found = unmarked.indexOf(wanted, at);
    if (found === -1) return false;
    at = found + wanted.length;
  }
  return true;
}

/**
 * Where one command in a line ends and the next begins, for a deny or an ask
 * rule: `;`, `&`, `|`, a line break, the parentheses of a subshell or of
 * `$( )`, a backtick, the braces of a group, and a redirection, whose target
 * is no word of the command.
 */
const SEPARATORS = /[;&|\n\r()`{}<>]/;

/** The `$` of ANSI-C quoting, `$'rm'`, or of `$"rm"`, which the shell takes away with the quotes. */
const DOLLAR_QUOTE = /\$(?=['"])/g;

/** The marks the shell takes away from a word as it reads it. */
const QUOTING = /['"\\]/g;

/**
 * The shell's words that begin a clause and are followed by a command, as in
 * `if true; then rm -rf x; fi` or `for f in a; do rm x; done`, and `!`, which
 * only turns the command's exit status round.
 */
const CLAUSE_WORDS: readonly string[] = ["!", "if", "then", "else", "elif", "do", "while", "until"];

/**
 * The words of every command in the line, read loosely, for a deny or an ask
 * rule: each command split at the shell's separators, each word with its
 * quotes and backslashes taken out, and the variables set before a command,
 * a `!` and a word that begins a clause passed over. A command with no words
 * is left out.
 */
export function looseCommandWords(command: string): string[][] {
  const commands: string[][] = [];
  for (const part of command.split(SEPARATORS)) {
    const words = part
      .split(/\s+/u)
      .map((word) => word.replace(DOLLAR_QUOTE, "").replace(QUOTING, ""))
      .filter((word) => word !== "");
    let first = 0;
    for (;;) {
      const word = words[first];
      if (word === undefined) break;
      if (!ASSIGNMENT.test(word) && !CLAUSE_WORDS.includes(word)) break;
      first += 1;
    }
    if (first < words.length) commands.push(words.slice(first));
  }
  return commands;
}

/**
 * `looseCommandWords` with its steps taken from `budget` before the line is
 * read: a stop's steps for each character, as its splitting takes about as
 * long.
 */
export function looseReading(command: string, budget: ReadingBudget): string[][] {
  spend(budget, command.length * STEPS_AT_A_STOP);
  return looseCommandWords(command);
}

/**
 * A variable set before a command, in the second reading, its value already
 * read: `NAME=value`, and `NAME+=value` and `NAME[key]=value` too, so that
 * `FOO="a b" git push` is `git push`.
 */
const SETTING = /^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]*\])?\+?=/;

/** A variable's name, which an array's subscript may follow, as in `A[1]=…`. */
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** A word that zsh reads as the name of a variable a redirection sets to its file's number, `{fd}` in `{fd}>x`. */
const FD_NAME = /^\{[A-Za-z_][A-Za-z0-9_]*\}$/;

/** The longest word read as a `FD_NAME`. */
const LONGEST_FD_NAME = 64;

/**
 * Whether a word is a `FD_NAME`. A longer word is not tested, since a test
 * makes a copy of a word built in pieces, and each word of substitutions
 * inside one another holds the rest of the line. Each character a test
 * looks at costs a step.
 */
function isFdName(word: string, budget: ReadingBudget): boolean {
  if (word.length > LONGEST_FD_NAME || !word.startsWith("{")) return false;
  spend(budget, word.length);
  return FD_NAME.test(word);
}

/**
 * The commands in `COMMAND_RUNNERS` that execute commands read from their
 * standard input (a pipe, here-document or here-string), as `bash <<E` and
 * `echo 'git push' | bash` do, unlike `time` or `nohup`.
 */
const STDIN_COMMAND_RUNNERS: readonly string[] = [
  "ash",
  "bash",
  "cmd",
  "csh",
  "dash",
  "fish",
  "ksh",
  "parallel",
  "powershell",
  "pwsh",
  "sh",
  "tcsh",
  "xargs",
  "zsh",
];

/** Whether a command may execute commands supplied on stdin, directly or via a wrapper such as `sudo bash`. */
function readsCommandsFromStdin(words: readonly string[]): boolean {
  if (!startsWithRunner(words)) return false;
  return words.some((word) => {
    if (MAY_BE_ANYTHING.test(word)) return true;
    if (STDIN_COMMAND_RUNNERS.includes(programOf(word))) return true;
    const stripped = stripExpansions(word);
    return (
      stripped !== word && (stripped === "" || STDIN_COMMAND_RUNNERS.includes(programOf(stripped)))
    );
  });
}

/** Whether an unquoted here-document body contains a closed substitution or backtick that may run a command. */
function mayExpandCommand(body: string): boolean {
  return (
    (body.includes("$(") && body.includes(")")) ||
    (body.includes("${") && body.includes("}")) ||
    (body.includes("$[") && body.includes("]")) ||
    body.includes("`")
  );
}

/**
 * The words passed over before a command in the second reading: those of the first, a group's braces, and zsh's `-`.
 */
const WORDS_BEFORE_A_COMMAND: readonly string[] = [...CLAUSE_WORDS, "{", "}", "-"];

/**
 * The shell's words after which bash 3.2 takes a `time` as its own word,
 * which times the command after it, as it does at the start of a command
 * after `;`, `&`, `&&`, `||`, `(` or a line break. After `|`, `!`, `if`,
 * `while` or a variable set, `time` is the name of a program.
 */
const WORDS_BEFORE_TIME: readonly string[] = ["{", "do", "then", "else"];

/**
 * How many times the second reading reads a quoted word after a program that
 * runs another, one inside another. A line with such a word deeper than that
 * is held back by its words in order, as one too long to read
 * (`TooLongToRead`).
 */
const MOST_READINGS_INSIDE = 8;

/**
 * What a `$( )`, `<( )` or backticks the second reading has read stands for
 * in a word it reads again as a line: the shell's empty substitution. Read
 * again, the commands inside would be read once more at each level, which
 * takes twice as long for each one inside another.
 */
const READ_ALREADY = "$()";

/** A command being read: the line's own, or one inside `$( )`, `$[ ]`, `<( )` or backticks. */
interface Frame {
  words: string[];
  /** Each of its words as it is read again, after a program that runs another. */
  again: string[];
  /** The word being read, once one has begun. */
  word: string | undefined;
  /** The word being read as it is read again, with `READ_ALREADY` for each substitution in it. */
  wordAgain: string;
  /** Whether the word being read holds a quote or a backslash: a here-document whose end does joins none of its lines. */
  quotedWord: boolean;
  /**
   * In the zsh reading, the `(` open in the word being read, which zsh
   * reads as part of it, as a pattern's group, with the blanks, line breaks
   * and `#` in it, though a `;`, `&` or `|` ends it.
   */
  group: number;
  /** What the next word is: one of the command's, a redirection's target, a here-string, or a here-document's end. */
  next: "word" | "target" | "here-string" | "here" | "here-tabs";
  /** Here-strings attached to the current command (`<<<`), to read as lines if the command runs code or pipes into one. */
  hereStrings: string[];
  /** Here-documents begun by the current command. */
  commandHeres: HereDoc[];
  /** Arguments (and here-strings) of upstream commands in the current pipeline. */
  pipeArgs: string[];
  /** Here-documents begun by upstream commands in the current pipeline. */
  pipeHeres: HereDoc[];
  /** What ends it: `)`, `]`, a backtick, or nothing for the line's own. */
  end: string;
  /** The subshells open in it, whose `)` does not end it. */
  open: number;
  /** Where the arithmetic in it, `(( ))`, `$(( ))` or `$[ ]`, ends, at the first of its two `)` or its `]`, or -1 before any. */
  arithmeticTo: number;
  /** Where it began in the line, for the word it is part of. */
  from: number;
  /** Whether it is inside double quotes. */
  quoted: boolean;
  /** For a `${ }` frame, whether it was opened inside double quotes or arithmetic, where quotes stay plain. */
  outerQuoted: boolean;
  /** Which backslashes at the end of a line in a comment in it join the line to the next. */
  joins: Joins;
  /**
   * Where the word being read goes on to, past spaces and the shell's
   * operators: the `]` that ends an array's subscript, or where the frame
   * ends when none does.
   */
  wordTo: number;
  /**
   * Where it ends: at the `)` at which bash ends a `$( )` or `<( )`, the
   * backtick that ends backticks or the `]` of a `$[ ]`, or -1 where the line
   * does not say.
   */
  closeAt: number;
  /**
   * Where it ends at the latest: at its own `closeAt`, or at that of the one
   * it is inside, or at the `]` of the array's subscript it was opened in.
   */
  limit: number;
  /** Whether its limit is the `]` of an array's subscript, where the frame it was opened in goes on. */
  capped: boolean;
  /** Whether the command being read has had a redirection, after which bash reads no array's subscript. */
  redirected: boolean;
  /** Whether a `time` as the next word of the command being read is the shell's own word (`WORDS_BEFORE_TIME`). */
  timeWord: boolean;
  /** Whether the last word of the command being read is the shell's own `time`, which `-p` may follow. */
  afterTime: boolean;
  /**
   * Whether the command's words so far are only variables set, the shell's
   * words that begin a command, and its `time` or `time -p`, after which bash
   * reads an array's subscript.
   */
  settingsOnly: boolean;
  /**
   * Whether the command's last word is a `{fd}`, after its first word, with
   * only blanks after it, which zsh reads as part of a redirection that
   * follows (`FD_NAME`).
   */
  fdWord: boolean;
}

function frameAt(end: string, from: number, closeAt: number, limit: number, joins: Joins): Frame {
  return {
    words: [],
    again: [],
    word: undefined,
    wordAgain: "",
    quotedWord: false,
    group: 0,
    next: "word",
    hereStrings: [],
    commandHeres: [],
    pipeArgs: [],
    pipeHeres: [],
    end,
    open: 0,
    arithmeticTo: -1,
    from,
    quoted: false,
    outerQuoted: false,
    joins,
    wordTo: -1,
    closeAt,
    limit,
    capped: false,
    redirected: false,
    timeWord: true,
    afterTime: false,
    settingsOnly: true,
    fdWord: false,
  };
}

/**
 * A part of a line that `pastPart` is inside: what ends it, where its text
 * begins, and in a `$( )` or `<( )` outside double quotes, and a `( )`
 * inside one, where that `$( )` text begins, for its comments, or -1.
 */
interface Part {
  end: string;
  from: number;
  comments: number;
}

/** What comes before a `#` that begins a comment inside a `$( )`, as bash 3.2 finds its end. */
const BEFORE_A_COMMENT = /[ \t\n]/;

/** What opens a pair inside a part that `)` or `]` ends, and for any other part nothing. */
function opening(end: string): string {
  return end === ")" ? "(" : end === "]" ? "[" : "";
}

/**
 * Where one reading of a line found that parts of it end, by the kind of
 * part and where its text begins: just past the end, or -1 when it does not
 * end before `limit`. Each part is read once, so a line of `((` or `$[`
 * many times over is read in a time that grows with its length alone.
 */
type PartEnds = Map<
  string,
  { to: number; limit: number; dropped?: number; rel?: number; drops?: readonly number[] }
>;

/**
 * What the zsh reading of a line knows of where its parts end: `parts` as
 * `PartEnds`, and in `noEnds`, for each kind of part and limit, the places
 * at which `zshPastPart` was inside a first part of that kind, with nothing
 * else open, that did not end before that limit. A part of that kind that
 * begins there, or that the reading is inside at one of them, does not end
 * before it either, so a line of `"$${` many times over, whose parts all
 * run to its end, is read in a time that grows with its length alone.
 */
interface ZshEnds {
  parts: PartEnds;
  noEnds: Map<string, Set<number>>;
}

/** What `ends` says of where the part `key` names ends before `limit`, as `pastPart` answers, or undefined. */
function knownEnd(ends: PartEnds, key: string, limit: number): number | undefined {
  const found = ends.get(key);
  if (found === undefined) return undefined;
  if (found.to !== -1) return found.to <= limit ? found.to : -1;
  return limit <= found.limit ? -1 : undefined;
}

/**
 * Where a part of the line that begins at `from` ends, just past the `}` of
 * a `${ }`, the `)` that ends a `$( )` or arithmetic or the `]` of `$[ ]`,
 * as the bash a Mac comes with finds it, or -1 when it does not end before
 * `limit`. An end that is escaped, quoted or inside backticks does not
 * count, nor a `}` inside another `${ }` or a `$( )` in double quotes, nor a
 * `)` or `]` that ends its own `(` or `[`. A `{` alone opens no other
 * `${ }`, a `}` inside a `$( )` outside double quotes ends one, a `)`
 * inside a `${ }` or a `$[ ]` ends a `$( )` or arithmetic, and a single
 * quote in a `${ }` is one inside double quotes too, as bash reads them.
 * zsh reads each of these otherwise (`zshPastPart`), the `{` outside double
 * quotes only, and a line with one is read both ways. In a `$( )` or `<( )`
 * outside double quotes, whose text begins at `comments`, a `#` there or
 * after a space, a tab or a line break begins a comment to the end of its
 * line, which a backslash before its line break joins to the next. Where
 * each part inside ends is kept in `ends`, and read from there. Each step
 * is taken from `budget`.
 */
function pastPart(
  command: string,
  from: number,
  end: "}" | ")" | "]",
  limit: number,
  ends: PartEnds,
  budget: ReadingBudget,
  comments = -1,
): number {
  // A `#` that begins the text of a `$( )` is a comment there, and in a `( )` inside it is not.
  const keyOf = (part: Part) => {
    const first = part.comments === part.from && command[part.from] === "#";
    return `${part.end}${part.comments === -1 ? "" : first ? "#!" : "#"}${part.from}`;
  };
  const parts: Part[] = [];
  let at = from;
  /** Enters a part whose text begins at `at`, or goes past it where its end is known: false when that is not before `limit`. */
  const enter = (end: string, comments = -1): boolean => {
    const part = { end, from: at, comments };
    const to = knownEnd(ends, keyOf(part), limit);
    if (to === undefined) parts.push(part);
    else if (to === -1) return false;
    else at = to;
    return true;
  };
  /** Where the character after each backslash and line break taken out together is. */
  const joined = new Set<number>();
  let going = enter(end, comments);
  while (going && parts.length > 0 && at < limit) {
    spend(budget, STEPS_AT_A_STOP);
    const part = parts.at(-1) as Part;
    const char = command[at] as string;
    const next = at + 1 < limit ? command[at + 1] : undefined;
    at += 1;
    if (char === "\\") {
      if (command[at] === "\n") joined.add(at + 1);
      at += 1;
    } else if (char === part.end) {
      parts.pop();
      ends.set(keyOf(part), { to: at, limit });
    } else if (part.end === "`") continue;
    else if (char === "#" && part.comments !== -1) {
      const hash = joinedBack(at - 1, joined);
      if (hash !== part.comments && !BEFORE_A_COMMENT.test(command[hash - 1] ?? "")) continue;
      const lineEnd = lineFrom(command, at, "any", budget).end;
      at = lineEnd === -1 ? limit : Math.min(lineEnd, limit);
    } else if (char === "`") going = enter("`");
    else if (char === "$" && next === "{" && opening(part.end) === "") {
      at += 1;
      going = enter("}");
    } else if (part.end === '"') {
      if (char === "$" && (next === "(" || next === "[")) {
        at += 1;
        going = enter(next === "(" ? ")" : "]");
      }
    } else if (char === '"') going = enter('"');
    else if (char === "'" || (char === "$" && next === "'")) {
      const quote = at;
      at = pastSingleQuote(command, at, char === "$", limit);
      spend(budget, at - quote);
    } else if (char === opening(part.end)) going = enter(part.end, part.comments);
  }
  if (going && parts.length === 0) return at;
  for (const part of parts) ends.set(keyOf(part), { to: -1, limit });
  return -1;
}

/**
 * Where a character at `at` stands as the shell reads the line, with the
 * backslash and line break before it taken out where the shell takes them
 * out together: `joined` holds where the character after each such pair is.
 */
function joinedBack(at: number, joined: ReadonlySet<number>): number {
  let to = at;
  while (joined.has(to)) to -= 2;
  return to;
}

/**
 * Just past the `'` that ends a single quote whose text begins at `at`, or
 * after the `$` of `$'…'` when `ansi`, in which a backslash keeps the
 * character after it, or past `limit` when none does before it.
 */
function pastSingleQuote(command: string, at: number, ansi: boolean, limit: number): number {
  let to = ansi ? at + 1 : at;
  while (to < limit) {
    const code = command.charCodeAt(to);
    if (code === 39) break;
    to += ansi && code === 92 ? 2 : 1;
  }
  return to + 1;
}

/**
 * Which backslashes at the end of a line join it to the next: any, as in a
 * comment in a `$( )` outside double quotes that bash reads; one not escaped
 * by another, after an even number of them, as in a here-document whose end
 * is not quoted, in backticks and in a `$( )` inside double quotes that bash
 * runs; or none, as in a comment elsewhere.
 */
type Joins = "any" | "odd" | "none";

/**
 * The line that begins at `at`, with each backslash and line break that
 * `joins` takes out taken out, and where it ends: at its line break, or -1
 * at the end of the command. Each character passed over costs a step.
 */
function lineFrom(
  command: string,
  at: number,
  joins: Joins,
  budget: ReadingBudget,
): { text: string; end: number } {
  let text = "";
  let from = at;
  for (;;) {
    const end = command.indexOf("\n", from);
    spend(budget, (end === -1 ? command.length : end + 1) - from);
    if (end === -1) return { text: text + command.slice(from), end };
    let backslashes = 0;
    while (end - backslashes > from && command[end - backslashes - 1] === "\\") backslashes += 1;
    const joined = joins === "any" ? backslashes > 0 : joins === "odd" && backslashes % 2 === 1;
    if (!joined) return { text: text + command.slice(from, end), end };
    text += command.slice(from, end - 1);
    from = end + 1;
  }
}

/** The shell a line is read as: the bash a Mac comes with, 3.2, or zsh, the shell a Mac's Terminal opens. */
type Shell = "bash" | "zsh";

/** What kind of part of a line `zshPastPart` is inside: what ends it, and how zsh reads the quotes in it. */
interface ZshKind {
  end: string;
  /** Whether a single quote and `$'` are plain characters in it: inside double quotes and in arithmetic. */
  plainQuotes: boolean;
  /** Whether it is arithmetic, in which a double quote is a plain character too. */
  math: boolean;
}

function zshPart(end: string, plainQuotes: boolean, math = false): ZshKind {
  return { end, plainQuotes, math };
}

/** A here-document begun in a `$( )` that zsh reads: the word it ends at, whether its tabs are taken out, and how its lines join. */
interface ZshHere {
  end: string;
  tabs: boolean;
  joins: Joins;
}

/** A part of a line that `zshPastPart` is inside: its kind, where its text begins, and the `case` commands open in it. */
interface ZshPart extends ZshKind {
  from: number;
  /** In a `$( )`, the `case` commands open in it, in which a `)` ends a pattern. */
  cases: number;
  /** In a `$( )`, and a `( )` inside one, the here-documents begun in it whose lines begin at its next line break. */
  heres: ZshHere[];
  /**
   * The backslashes with a line break after them in its text, which zsh
   * takes out of arithmetic as it reads it, but for those in a `$( )`
   * inside, whose text zsh keeps as it is.
   */
  dropped: number;
  /**
   * In arithmetic, the `[` less the `]` so far in its text and in the `( )`
   * inside it, which zsh counts as one with the `[` open where it begins, but
   * not in a `$( )`, `${ }`, `$[ ]` or arithmetic inside it, which it counts
   * on their own. A `]` that takes the count below nothing makes it no
   * arithmetic to zsh.
   */
  rel: number;
  /**
   * For each count below where it began that `rel` came to, first -1, then
   * -2 and so on, the backslashes and line breaks taken out before it
   * (`dropped`): with `n` of `[` open where it begins, the `n`th is where it
   * has a `]` too many. Each part is so read once, for any count it begins at.
   */
  drops: number[];
  /** Whether it is a `( )` inside arithmetic, which counts with the part it is in. */
  shares: boolean;
}

/** What ends a word, for a `case` or an `esac` in a `$( )`. */
const WORD_END = /[\s;&|()<>]/u;

/** What comes before a `#` that begins a comment inside a `$( )`, as zsh reads it (`zshPastPart`). */
const BEFORE_A_ZSH_COMMENT = /[ \t\n;&|]/;

/**
 * The here-document whose `<<` is just before `at` in a `$( )` that zsh
 * reads, with the word it ends at, its quotes and backslashes taken out,
 * and where that word ends, or undefined when no word follows.
 */
function zshHereAt(
  command: string,
  at: number,
  limit: number,
): { here: ZshHere; to: number } | undefined {
  const tabs = command[at] === "-";
  let to = tabs ? at + 1 : at;
  while (command[to] === " " || command[to] === "\t") to += 1;
  let end = "";
  let quoted = false;
  while (to < limit && !WORD_END.test(command[to] as string)) {
    const char = command[to] as string;
    if (char === "\\") {
      end += command[to + 1] ?? "";
      quoted = true;
      to += 2;
    } else if (char === "'" || char === '"') {
      const close = command.indexOf(char, to + 1);
      const stop = close === -1 || close >= limit ? limit : close;
      end += command.slice(to + 1, stop);
      quoted = true;
      to = stop + 1;
    } else {
      end += char;
      to += 1;
    }
  }
  if (end === "" && !quoted) return undefined;
  return { here: { end, tabs, joins: quoted ? "none" : "odd" }, to: Math.min(to, limit) };
}

/** The shell's words after which a command begins, so a `case` after one begins a `case` command. */
const WORDS_BEFORE_A_CASE: readonly string[] = WORDS_BEFORE_A_COMMAND.filter(
  (word) => word !== "}" && word !== "-",
);

/**
 * Whether a `$( )` that zsh reads has a `case` begin at `at`, or an `esac`
 * that ends one: +1, -1 or 0. Each character looked back over costs a step.
 */
function caseAt(command: string, at: number, part: ZshPart, budget: ReadingBudget): number {
  const word = command.startsWith("case", at)
    ? "case"
    : command.startsWith("esac", at)
      ? "esac"
      : "";
  if (word === "" || !WORD_END.test(command[at + 4] ?? " ")) return 0;
  if (word === "esac") return part.cases > 0 && WORD_END.test(command[at - 1] ?? " ") ? -1 : 0;
  // A `case` only where a command begins: after `(`, `;`, `&`, `|` or a line break, past any of
  // the shell's words that begin a command, such as `then` or `{`.
  let before = at - 1;
  for (;;) {
    const blanks = before;
    while (command[before] === " " || command[before] === "\t") before -= 1;
    spend(budget, blanks - before + 1);
    if ("(;&|\n".includes(command[before] ?? "\n")) return 1;
    let start = before;
    while (start > 0 && !WORD_END.test(command[start - 1] as string)) start -= 1;
    spend(budget, before - start + 1);
    if (!WORDS_BEFORE_A_CASE.includes(command.slice(start, before + 1))) return 0;
    before = start - 1;
  }
}

/**
 * `pastPart` as zsh finds the end of a `${ }`, or of arithmetic, `(( ))`,
 * `$(( ))` or `$[ ]`, whose `first` kind of part says which. In arithmetic
 * and inside double quotes, a `${ }` there among them, a single quote and
 * `$'` are plain characters, and in arithmetic a double quote too. A `${ }`
 * holds its own `)`, and elsewhere a `{` in it opens a pair of braces that
 * its next `}` ends, as in `${B:-{}x}`. A `$( )` is passed over whole, with
 * its quotes, its parentheses, the arithmetic and the patterns of a `case`
 * in it, its comments and its here-documents' lines. Each step is taken
 * from `budget`. Where the `first` part ends, `counted.dropped` is set to
 * the backslashes and line breaks in it that zsh takes out, and
 * `counted.badAt` to where it has a `]` too many (`ZshPart`).
 */
function zshPastPart(
  command: string,
  from: number,
  first: ZshKind,
  limit: number,
  known: ZshEnds,
  budget: ReadingBudget,
  counted?: { dropped: number; badAt?: number },
): number {
  const ends = known.parts;
  const kindOf = (part: ZshKind) =>
    `${part.end}${part.plainQuotes ? "q" : ""}${part.math ? "m" : ""}`;
  const keyOf = (part: ZshPart) => `${kindOf(part)}${part.from}`;
  const parts: ZshPart[] = [];
  let at = from;
  // In a `$( )` the `case` commands and the here-documents open in it count too, so it is left out.
  const noEndsKey = first.end === ")" && !first.math ? undefined : `${kindOf(first)}@${limit}`;
  const noEnds = noEndsKey === undefined ? undefined : known.noEnds.get(noEndsKey);
  /** Where this reading was inside its first part with nothing else open. */
  const tops: number[] = [];
  /**
   * Enters a part whose text begins at `at`, or goes past it where its end is known: false when
   * that is not before `limit`. A `( )` in arithmetic `shares` its count of `[` with the part
   * it is in.
   */
  const enter = (kind: ZshKind | ZshPart, shares = false): boolean => {
    // A `( )` inside a `$( )` shares its here-documents.
    const part: ZshPart = {
      heres: [],
      ...kind,
      from: at,
      cases: 0,
      dropped: 0,
      rel: 0,
      drops: [],
      shares,
    };
    const to = knownEnd(ends, keyOf(part), limit);
    if (to === undefined) parts.push(part);
    else if (to === -1) return false;
    else {
      at = to;
      const known = ends.get(keyOf(part));
      ended(part, known?.dropped ?? 0, known?.rel ?? 0, known?.drops ?? []);
    }
    return true;
  };
  /**
   * Counts what zsh takes out of a part that ended in the part it is in, or for `counted`, and
   * for one that `shares`, its `[` and `]` with those of the part it is in: each count below
   * nothing it comes to there, from the count that part has (`STEPS_TO_KEEP_A_COUNT`).
   */
  const ended = (part: ZshPart, dropped: number, rel: number, drops: readonly number[]) => {
    const outer = parts.at(-1);
    if (outer === undefined) {
      if (counted !== undefined) {
        counted.dropped = dropped;
        counted.badAt = drops[0];
      }
      return;
    }
    if (part.shares) {
      for (let below = outer.drops.length + outer.rel; below < drops.length; below += 1) {
        spend(budget, STEPS_TO_KEEP_A_COUNT);
        outer.drops.push(outer.dropped + (drops[below] as number));
      }
      outer.rel += rel;
    }
    if (part.end !== ")" || part.math) outer.dropped += dropped;
  };
  /**
   * Whether a `#` at `hash` in a `$( )` begins a comment: at the start of its
   * text, or after a space, a tab, a line break, `;`, `&` or `|`. One after a
   * `(` is read as no comment: zsh reads it as one after a `(` that begins a
   * subshell, but not in a word, as in `echo (#i)x`. A backslash and a line
   * break before it, which zsh takes out together, do not count.
   */
  const beginsComment = (at: number, part: ZshPart) => {
    const hash = joinedBack(at, joined);
    return (
      (hash === part.from && command[hash - 2] === "$") ||
      BEFORE_A_ZSH_COMMENT.test(command[hash - 1] ?? "")
    );
  };
  /** Where the character after each backslash and line break taken out together is. */
  const joined = new Set<number>();
  let going = enter(first);
  while (going && parts.length > 0 && at < limit) {
    spend(budget, STEPS_AT_A_STOP);
    if (parts.length === 1 && noEndsKey !== undefined) {
      if (noEnds?.has(at)) {
        going = false;
        break;
      }
      tops.push(at);
    }
    const part = parts.at(-1) as ZshPart;
    const char = command[at] as string;
    const next = at + 1 < limit ? command[at + 1] : undefined;
    if (part.end === ")" && !part.math) part.cases += caseAt(command, at, part, budget);
    at += 1;
    if (char === "\\") {
      if (command[at] === "\n") {
        joined.add(at + 1);
        part.dropped += 1;
      }
      at += 1;
    } else if (char === part.end && part.cases === 0) {
      parts.pop();
      const { dropped, rel, drops } = part;
      ends.set(keyOf(part), { to: at, limit, dropped, rel, drops });
      ended(part, dropped, rel, drops);
    } else if (part.end === "`") continue;
    // zsh reads `$$` as one parameter, whose second `$` begins nothing, though a `( )` after it
    // is read as a `$( )`, which ends where zsh ends the `( )` it reads as part of the word, and
    // a `'` after it as `$'`, the start of ANSI-C quotes.
    else if (char === "$" && next === "$" && !"('".includes(command[at + 1] ?? "")) at += 1;
    else if (part.end === ")" && !part.math && char === "#" && beginsComment(at - 1, part)) {
      const lineEnd = command.indexOf("\n", at);
      const hash = at;
      at = lineEnd === -1 ? limit : Math.min(lineEnd, limit);
      spend(budget, at - hash);
    } else if (part.end === ")" && !part.math && char === "<" && next === "<") {
      // `<<<` is a here-string, and `<<` or `<<-` begins a here-document.
      const begun = command[at + 1] === "<" ? undefined : zshHereAt(command, at + 1, limit);
      if (begun === undefined) at += 1;
      else {
        part.heres.push(begun.here);
        spend(budget, begun.to - at);
        at = begun.to;
      }
    } else if (part.end === ")" && !part.math && char === "\n" && part.heres.length > 0) {
      for (const here of part.heres) {
        let ended = false;
        while (at < limit && !ended) {
          const line = lineFrom(command, at, here.joins, budget);
          ended = (here.tabs ? line.text.replace(/^\t+/, "") : line.text) === here.end;
          at = line.end === -1 ? limit : line.end + 1;
        }
      }
      part.heres.length = 0;
      at = Math.min(at, limit);
    } else if (char === "`") going = enter(zshPart("`", false));
    else if (char === "$" && next === "{") {
      at += 1;
      going = enter(zshPart("}", part.plainQuotes));
    } else if (char === "$" && next === "(") {
      // `$((` as arithmetic, whose second `(` then opens a pair of its own.
      const math = at + 1 < limit && command[at + 1] === "(";
      at += 1;
      going = enter(zshPart(")", math, math));
    } else if (char === "$" && next === "[") {
      at += 1;
      going = enter(zshPart("]", true, true));
    } else if (char === '"') {
      if (!part.math) going = enter(zshPart('"', true));
    } else if ((char === "'" || (char === "$" && next === "'")) && !part.plainQuotes) {
      const quote = at;
      at = pastSingleQuote(command, at, char === "$", limit);
      spend(budget, at - quote);
    } else if (part.end === ")" && !part.math && char === "(" && next === "(") {
      // `((` as arithmetic, as `$((` is, whose second `(` then opens a pair of its own.
      going = enter(zshPart(")", true, true));
    } else if (part.end === ")" && part.math && (char === "[" || char === "]")) {
      // zsh counts the brackets in arithmetic, in the `( )` inside it too, and a `]` too many
      // makes it no arithmetic.
      part.rel += char === "[" ? 1 : -1;
      if (-part.rel > part.drops.length) {
        spend(budget, STEPS_TO_KEEP_A_COUNT);
        part.drops.push(part.dropped);
      }
    } else if (
      char === opening(part.end) ||
      (char === "{" && part.end === "}" && !part.plainQuotes)
    ) {
      going = enter(part, part.end === ")" && part.math);
    }
  }
  if (going && parts.length === 0) return at;
  for (const part of parts) ends.set(keyOf(part), { to: -1, limit });
  if (noEndsKey !== undefined && tops.length > 0) {
    const failed = noEnds ?? new Set<number>();
    for (const top of tops) failed.add(top);
    known.noEnds.set(noEndsKey, failed);
  }
  return -1;
}

/**
 * The words of every command in the line, read a second time, as the shell
 * reads it, for a deny or an ask rule, which matches a command of either
 * reading: a quoted word is one word whatever it holds, `fix(parser): x` or
 * `a & b`; `$( )`, `$[ ]`, `${ }` and backticks are part of the word they
 * are in, inside double quotes too, and the commands inside them, including
 * those inside a `${ }`, are read as well; backticks end at the next
 * backtick not escaped, and a `$( )` or `<( )` at the `)` where bash ends
 * it by counting parentheses, whatever a `$[ ]`, a `${ }` or a
 * here-document inside it holds (`pastPart`), and each of them, and a
 * `${ }`, inside a `$[ ]` or an array's subscript ends at the latest at the
 * `]` that ends that; a backslash and a line break
 * are taken out together, as the shell joins the lines; a redirection and
 * its target, with its number, as in `2>&1`, a here-document's lines and a
 * comment are passed over, though a here-document's lines begin after a
 * line break outside arithmetic and outside a `$( )`, `$[ ]`, `<( )` or
 * backticks begun after it, and one begun inside them takes no lines past
 * where they end; in arithmetic,
 * `(( ))`, `$(( ))` or `$[ ]`, a `<<` shifts and a `#` begins no comment,
 * and an array's subscript where a variable is set, after the shell's
 * `time` too and before any redirection, as in `A[1<<2]=7`, is part of its
 * word up to its `]`; a `${ }` ends at the `}` bash ends it at, past a
 * quoted one; an unclosed quote runs to the end; and the variables set
 * before a command, `FOO="a b"`, `PATH+=…` and `A[1]=…`, a `!`, a word that
 * begins a clause and a group's braces are passed over; and in zsh, a
 * `{fd}` before a redirection, after a command's first word, is part of that
 * redirection. A line with a `${ }`, arithmetic or
 * a subscript, or a `$( )` that bash ends where this reading would not or
 * inside a comment or a here-document's lines, which zsh may read
 * otherwise than bash, is read again as zsh reads it, past the `${` of a
 * `${ }` it finds no end to, and the commands of both readings are kept
 * (`zshPastPart`). A word with
 * a space in it, after a program that runs another or a first word that may
 * stand for one (`programStarts`), as in `bash -c '…'`, is read as a line of
 * its own too, with the substitutions in it already read
 * left out (`READ_ALREADY`), up to `MOST_READINGS_INSIDE` such words one
 * inside another. Its steps are taken from `budget`, and when the line needs
 * more than it has left, or a word to read deeper than that, it throws
 * `TooLongToRead`.
 */
export function shellCommandWords(
  command: string,
  budget: ReadingBudget = readingBudget(),
): string[][] {
  return readAsTheShell(command, 0, budget);
}

/** The length past which a word is left out of `wordsKey`, and compared on its own. */
const LONG_WORD = 64;

/**
 * A key shared by every command with the same words, made without reading a
 * long word through, which a substitution inside others can make as long as
 * the line: such a word stands as its length, and is compared on its own.
 */
function wordsKey(words: readonly string[]): string {
  return words.map((word) => (word.length > LONG_WORD ? `\0${word.length}` : word)).join("\0");
}

/**
 * `shellCommandWords`, inside as many quoted words after a program that runs
 * another. A command both readings find is kept once.
 */
function readAsTheShell(
  command: string,
  inside: number,
  budget: ReadingBudget,
  hereBody = false,
): string[][] {
  const bash = readAs(command, "bash", budget, false, hereBody);
  const { commands, runLines, hereBodies } = bash;
  const found = new Map<string, number[]>();
  /** Keeps where the commands from `from` on are, by their words. */
  const keep = (from: number) => {
    for (let index = from; index < commands.length; index += 1) {
      const key = wordsKey(commands[index] as string[]);
      const same = found.get(key);
      if (same === undefined) found.set(key, [index]);
      else same.push(index);
    }
  };
  const isFound = (words: readonly string[]) =>
    (found.get(wordsKey(words)) ?? []).some((index) => {
      spend(budget, STEPS_AT_A_STOP);
      const other = commands[index] as string[];
      return other.length === words.length && other.every((word, at) => word === words[at]);
    });
  /** Adds the commands of another reading that no reading kept so far has found, and with `lines` its lines to read. */
  const merge = (reading: Reading, lines = true) => {
    for (const words of reading.commands) if (!isFound(words)) commands.push(words);
    if (!lines) return;
    const known = new Set(runLines);
    for (const line of reading.runLines) if (!known.has(line)) runLines.push(line);
    const knownHeres = new Set(hereBodies);
    for (const body of reading.hereBodies) if (!knownHeres.has(body)) hereBodies.push(body);
  };
  keep(0);
  // Where a rule that models the shell's own reader changed a reading, the line is read without
  // it too, in case the shell does not do what it says (`quirks`). The words bash's such reading
  // would read again as lines are not, as each `bash -c "…$${"` inside another would double them.
  if (bash.quirks) merge(readAs(command, "bash", budget, true, hereBody), false);
  if (bash.zshMayDiffer) {
    const zsh = readAs(command, "zsh", budget, false, hereBody);
    const before = commands.length;
    merge(zsh);
    if (zsh.quirks) {
      keep(before);
      merge(readAs(command, "zsh", budget, true, hereBody));
    }
  }
  if (runLines.length > 0 || hereBodies.length > 0) {
    // A line with words to read deeper than that is held back by its words in order, as one
    // too long to read.
    if (inside >= MOST_READINGS_INSIDE) throw new TooLongToRead();
    for (const line of runLines) {
      for (const words of readAsTheShell(line, inside + 1, budget)) commands.push(words);
    }
    for (const body of hereBodies) {
      for (const words of readAsTheShell(body, inside + 1, budget, true)) commands.push(words);
    }
  }
  return commands;
}

/** A here-document begun on a line, tracked so its body can be read for substitutions or shell input. */
interface HereDoc {
  end: string;
  tabs: boolean;
  joins: Joins;
  frame: Frame;
  /** True when the command (or a downstream stage in its pipeline) runs commands from stdin, as `bash <<E` does. */
  runner: boolean;
}

/** What one reading of a line finds. */
interface Reading {
  commands: string[][];
  /**
   * The words to read as lines of their own, after a program that runs
   * another, piped into one, in its here-document or here-string, and the
   * text of a `$( )` in double quotes where bash ends it as it expands the word.
   */
  runLines: string[];
  /** Unquoted here-document bodies whose `$( )`, `$[ ]`, `${ }` and backticks expand and run. */
  hereBodies: string[];
  /**
   * Whether zsh may read the line otherwise than bash: it holds a `${ }`,
   * arithmetic, an array's subscript, a `$$` before `{` or `[`, or one
   * before `'` outside double quotes; bash
   * ends a `$( )` or backticks where this reading would not, or inside a
   * comment or a here-document's lines; or bash joins the line of a comment
   * to the next.
   */
  zshMayDiffer: boolean;
  /**
   * Whether zsh's rules for arithmetic that is none to it, for a `]` too
   * many or the backslashes and line breaks it takes out, or for a `$(` with
   * them before its second `(`, changed this reading, or bash's `$$` inside
   * double quotes before a `{` or a `[`, which bash runs as one parameter but
   * ends the quotes past a `${ }` or a `$[ ]`. Each models the shell's own
   * reader and may miss what it does, so the line is read without them too.
   */
  quirks: boolean;
}

/**
 * The line read once, as `shell` reads it, with its steps taken from `budget`.
 * With `asBefore`, zsh's arithmetic is read without the rules that make it
 * none to zsh, a `]` too many and the backslashes and line breaks it takes
 * out, nor a `$(` with a backslash and a line break before its second `(`
 * read as arithmetic, and bash's `$${` inside double quotes is read as `$`
 * and a `${ }`, and its `$$[` as `$$` and a plain `[` (`quirks`).
 */
function readAs(
  command: string,
  shell: Shell,
  budget: ReadingBudget,
  asBefore = false,
  hereBody = false,
): Reading {
  const commands: string[][] = [];
  const runLines: string[] = [];
  const hereBodies: string[] = [];
  let zshMayDiffer = false;
  let quirks = false;
  const ends: PartEnds = new Map();
  const zshEnds: ZshEnds = { parts: ends, noEnds: new Map() };
  /** The here-documents begun on the line, each with the `$( )`, `<( )` or backticks it was begun in. */
  let heres: HereDoc[] = [];
  const root = frameAt(hereBody ? "}" : "", 0, -1, command.length, "none");
  if (hereBody) {
    root.quoted = true;
    root.outerQuoted = true;
  }
  const frames: Frame[] = [root];
  let frame = frames[0] as Frame;
  let at = 0;

  const add = (text: string, again = text) => {
    spend(budget, text.length + again.length);
    frame.word = (frame.word ?? "") + text;
    frame.wordAgain += again;
  };
  const dropWord = () => {
    frame.word = undefined;
    frame.wordAgain = "";
    frame.quotedWord = false;
    frame.group = 0;
  };
  /** Keeps what the command's words so far say of a subscript after them (`settingsOnly`). */
  const passWord = (word: string) => {
    if (!frame.settingsOnly) return;
    if (word === "time" && frame.timeWord) frame.afterTime = true;
    else if (word === "-p" && frame.afterTime) frame.afterTime = false;
    else if (SETTING.test(word) || WORDS_BEFORE_A_COMMAND.includes(word)) frame.afterTime = false;
    else frame.settingsOnly = false;
    frame.timeWord = WORDS_BEFORE_TIME.includes(word);
  };
  const endWord = () => {
    const { word, wordAgain, next, quotedWord } = frame;
    if (word === undefined) return;
    dropWord();
    frame.next = "word";
    if (next === "word") {
      frame.fdWord = !quotedWord && !frame.settingsOnly && isFdName(word, budget);
      frame.words.push(word);
      frame.again.push(wordAgain);
      passWord(word);
    } else if (next === "here-string") {
      if (wordAgain !== "") frame.hereStrings.push(wordAgain);
    } else if (next !== "target") {
      // Both shells join the lines of one whose end is not quoted before they compare each with it.
      const joins = quotedWord ? "none" : "odd";
      const here: HereDoc = { end: word, tabs: next === "here-tabs", joins, frame, runner: false };
      heres.push(here);
      frame.commandHeres.push(here);
    }
  };
  /** Ends the command being read, and says whether a `time` that begins the next is the shell's own word. */
  const endCommand = (timeWord = false, piped = false) => {
    endWord();
    frame.next = "word";
    frame.redirected = false;
    frame.timeWord = timeWord;
    frame.afterTime = false;
    frame.settingsOnly = true;
    frame.fdWord = false;
    const words: string[] = [];
    const again: string[] = [];
    for (const [index, word] of frame.words.entries()) {
      if (word === "") continue;
      words.push(word);
      again.push(frame.again[index] ?? word);
    }
    const commandHeres = frame.commandHeres;
    const hereStrings = frame.hereStrings;
    frame.words = [];
    frame.again = [];
    frame.commandHeres = [];
    frame.hereStrings = [];
    let first = 0;
    for (;;) {
      const word = words[first];
      if (word === undefined) {
        if (!piped) {
          frame.pipeArgs = [];
          frame.pipeHeres = [];
        }
        return;
      }
      if (!SETTING.test(word) && !WORDS_BEFORE_A_COMMAND.includes(word)) break;
      first += 1;
    }
    const found = words.slice(first);
    const args = again.slice(first + 1);
    commands.push(found);
    const runner = startsWithRunner(found);
    const hasStdin =
      hereStrings.length > 0 ||
      frame.pipeArgs.length > 0 ||
      commandHeres.length > 0 ||
      frame.pipeHeres.length > 0;
    // After a program that runs another, or a first word that may stand for one, each word with
    // a blank in it may be a command of its own, as in `bash -c '…'`. When the command reads
    // commands from stdin, as `bash` or `sudo sh` does, its here-strings, here-documents and
    // upstream pipeline arguments are read as lines too.
    if (runner) {
      for (const word of args) if (/\s/u.test(word)) runLines.push(word);
    }
    if (hasStdin && readsCommandsFromStdin(found)) {
      for (const text of hereStrings) runLines.push(text);
      for (const text of frame.pipeArgs) runLines.push(text);
      for (const here of commandHeres) here.runner = true;
      for (const here of frame.pipeHeres) here.runner = true;
    }
    if (piped) {
      if (args.length === 1) {
        const only = args[0] as string;
        if (only !== "") frame.pipeArgs.push(only);
      } else if (args.length > 1) {
        for (const word of args) if (/\s/u.test(word)) frame.pipeArgs.push(word);
        frame.pipeArgs.push(args.join(" "));
      }
      for (const text of hereStrings) frame.pipeArgs.push(text);
      for (const here of commandHeres) frame.pipeHeres.push(here);
    } else {
      frame.pipeArgs = [];
      frame.pipeHeres = [];
    }
  };
  /**
   * Opens a `$( )`, `$[ ]`, `<( )` or backticks at `at`, whose text begins
   * at `from`. A `$[ ]` ends at `endsAt`, its `]`. Backticks end at the next
   * backtick not escaped, as both shells end them, and in the bash reading a
   * `$( )` or `<( )` ends at the `)` where bash ends it by counting its
   * parentheses (`pastPart`), outside double quotes with its comments,
   * whatever is read inside. Each ends at the latest where the frame it is
   * in does, or at the `]` of the array's subscript it is in. A comment in
   * one that ends goes on to the next line after a backslash where bash takes out the
   * two: after any in a `$( )` or `<( )` outside double quotes, which bash
   * reads with their comments, and after one not escaped in backticks, as
   * zsh does too, and in a `$( )` inside double quotes.
   */
  const open = (end: string, from: number, endsAt = -1) => {
    const { quoted } = frame;
    const limit = latest();
    let closeAt = endsAt;
    let joins: Joins = end === "`" ? "odd" : "none";
    if (end === "`") {
      let to = from;
      while (to < limit && command[to] !== "`") to += command[to] === "\\" ? 2 : 1;
      spend(budget, to - from);
      closeAt = to < limit ? to : -1;
    } else if (end === ")" && shell === "bash") {
      const past = pastPart(command, from, ")", limit, ends, budget, quoted ? -1 : from);
      closeAt = past === -1 ? -1 : past - 1;
      joins = quoted ? "odd" : "any";
      if (quoted) {
        // As it expands the word, bash finds the end of a `$( )` in double quotes again, with a
        // `#` after a space, a tab or a line break as a comment, and runs the text to there.
        const expanded = pastPart(command, from, ")", limit, ends, budget, from - 1);
        if (expanded !== -1 && expanded !== past) runLines.push(command.slice(from, expanded - 1));
      }
    }
    const capped = closeAt === -1 && limit < frame.limit;
    // In one that does not end, no line is joined, so none is hidden.
    if (closeAt === -1) joins = "none";
    frame = frameAt(end, at, closeAt, closeAt === -1 ? limit : closeAt, joins);
    frame.capped = capped;
    frames.push(frame);
  };
  /**
   * Where a part of the line begun at `at` ends at the latest: where the
   * frame ends, or at the `]` of the array's subscript it is in, where bash
   * ends the subscript whatever the part holds.
   */
  const latest = () => (at < frame.wordTo ? frame.wordTo : frame.limit);
  /**
   * Where arithmetic whose `((` is just before `from` ends, at the `)` of its
   * second `(`, or -1 when no second `)` follows that one, and it is
   * subshells, as the shell tells them apart, and where the line is read on
   * from then: from the second `(`. zsh, though, when it finds a `)` with no
   * second one after it, reads on from as many characters past its second
   * `(` as it took out of the text before that `)`, two for each backslash
   * and line break, as in `"$((\<newline>)"`, which it reads on from the line
   * break, so that the `$( )` ends at the first `)`. A `]` too many in the
   * text, as in `$((#]))`, makes it no arithmetic to zsh either, which then
   * reads on from as many characters past its second `(` as it took out
   * before that `]`, and reads a `#` after the `(` as a comment.
   */
  const arithmeticEnd = (from: number): { end: number; resume: number } => {
    zshMayDiffer = true;
    const counted: { dropped: number; badAt?: number } = { dropped: 0 };
    const end =
      shell === "bash"
        ? pastPart(command, from, ")", frame.limit, ends, budget)
        : zshPastPart(
            command,
            from,
            zshPart(")", true, true),
            frame.limit,
            zshEnds,
            budget,
            counted,
          );
    const plain = { end: end !== -1 && command[end] === ")" ? end - 1 : -1, resume: from - 1 };
    if (shell === "bash" || asBefore) return plain;
    let found = plain;
    if (counted.badAt !== undefined) found = { end: -1, resume: from - 1 + 2 * counted.badAt };
    else if (plain.end === -1 && end !== -1) {
      found = { end: -1, resume: from - 1 + 2 * counted.dropped };
    }
    if (found.end !== plain.end || found.resume !== plain.resume) quirks = true;
    return found;
  };
  /** Opens a `$( )`, or a `$(( ))`, whose text is arithmetic, and goes past its opening. */
  const substitution = () => {
    open(")", at + 2);
    // zsh reads a backslash and a line break between `$(` and a second `(` as nothing.
    const joined = command.startsWith("\\\n(", at + 2);
    if (joined) zshMayDiffer = true;
    if (shell === "zsh" && joined && !asBefore) quirks = true;
    const second = shell === "zsh" && joined && !asBefore ? at + 4 : at + 2;
    if (command[second] !== "(") {
      at += 2;
      return;
    }
    const arithmetic = arithmeticEnd(second + 1);
    if (arithmetic.end === -1) {
      at = arithmetic.resume;
      return;
    }
    frame.open = 1;
    frame.arithmeticTo = arithmetic.end;
    at = second + 1;
  };
  /**
   * Opens a `$[ ]`, the older form of `$(( ))`, which its `]` ends whatever
   * is open inside it, and goes past its opening.
   */
  const bracketed = () => {
    zshMayDiffer = true;
    const limit = latest();
    const end =
      shell === "bash"
        ? pastPart(command, at + 2, "]", limit, ends, budget)
        : zshPastPart(command, at + 2, zshPart("]", true, true), limit, zshEnds, budget);
    // One that does not end is no arithmetic the shell runs, and its text is read as it is.
    if (end === -1) {
      if (frame.end !== "}") add("$[");
    } else {
      open("]", at + 2, end - 1);
      frame.arithmeticTo = end - 1;
    }
    at += 2;
  };
  /** Whether the text being read is arithmetic, in which `<<` shifts and `#` is no comment. */
  const inArithmetic = () => at < frame.arithmeticTo;
  /**
   * Whether a `[` at `at` begins an array's subscript, as in `A[1<<2]=7`,
   * which bash reads to its `]` as part of the word: after a name, where a
   * variable can be set, after the shell's `time` or `time -p` too, outside
   * arithmetic and before any redirection. zsh reads the line otherwise.
   */
  const beginsSubscript = () => {
    const { word, redirected } = frame;
    if (shell !== "bash" || word === undefined || frame.next !== "word" || redirected) return false;
    if (inArithmetic()) return false;
    const start = at - word.length;
    spend(budget, word.length);
    if (!NAME.test(word) || command.slice(start, at) !== word) return false;
    if (start > 0 && !WORD_END.test(command[start - 1] as string)) return false;
    return frame.settingsOnly;
  };
  /** Whether a quote is a plain character here, as in arithmetic that zsh reads. */
  const plainQuote = () => shell === "zsh" && inArithmetic();
  /** Ends the innermost `$( )`, `$[ ]`, `${ }`, `<( )` or backtick at `to`, and adds its text to the word it is in. */
  const close = (to: number) => {
    const isBraced = frame.end === "}";
    if (!isBraced) {
      endCommand();
      // A here-document begun inside, on the line it closes on, takes no lines after it.
      spend(budget, heres.length);
      heres = heres.filter((here) => here.frame !== frame);
    }
    const { from } = frame;
    frames.pop();
    frame = frames.at(-1) as Frame;
    if (frame.end !== "}") add(command.slice(from, to), READ_ALREADY);
  };
  /**
   * Adds `$$`, the shell's own process number, to the word as one parameter,
   * as both shells read it, inside double quotes too, so its second `$`
   * begins nothing. zsh reads a `[ ]` or `{ }` after it as part of the word,
   * up to the `]` or `}` that ends it, as in `$$[1]` or `$${a b}`, the `[ ]`
   * as arithmetic, with its quotes plain characters, and bash does not, so a
   * line with one is read as zsh reads it too. zsh reads a `( )` after it as
   * part of the word too, and the zsh reading reads the second `$` and the
   * `( )` as a `$( )`, which ends there too, and outside double quotes the
   * second `$` and a `'` after it as the start of ANSI-C quotes, `$'…'`.
   */
  const dollars = () => {
    add("$$");
    at += 2;
    const after = command[at];
    // Outside double quotes zsh reads `$$'` as `$` and the `$'` of ANSI-C quotes.
    if (after === "'" && !frame.quoted) zshMayDiffer = true;
    if (after !== "[" && after !== "{") return;
    zshMayDiffer = true;
    if (shell === "bash") return;
    const kind = after === "[" ? zshPart("]", true, true) : zshPart("}", frame.quoted);
    const end = zshPastPart(command, at + 1, kind, latest(), zshEnds, budget);
    if (end === -1) return;
    add(command.slice(at, end));
    at = end;
  };
  /**
   * Opens a `${ }` at `at` so commands inside its substitutions are read too,
   * while adding the `${ }` whole to its word, though not past the arithmetic
   * it is in.
   */
  const braced = () => {
    zshMayDiffer = true;
    const limit = latest();
    const end =
      shell === "bash"
        ? pastPart(command, at + 2, "}", limit, ends, budget)
        : zshPastPart(
            command,
            at + 2,
            zshPart("}", frame.quoted || inArithmetic()),
            limit,
            zshEnds,
            budget,
          );
    if (end === -1 && shell === "zsh") {
      // zsh runs no part of a line in which a `${ }` does not end, so what follows its `${` is
      // read on, in case it ends where `zshPastPart` does not find.
      if (frame.end !== "}") add("${");
      at += 2;
      return;
    }
    const past = end === -1 ? limit : end;
    const to = inArithmetic() ? Math.min(past, frame.arithmeticTo) : past;
    const closed = end !== -1 && end <= to;
    const closeAt = closed ? end - 1 : -1;
    const stop = closed ? closeAt : to;
    const quoted = frame.quoted || inArithmetic();
    const capped = closeAt === -1 && stop < frame.limit;
    frame = frameAt("}", at, closeAt, stop, "none");
    frame.quoted = quoted;
    frame.outerQuoted = quoted;
    frame.capped = capped;
    frames.push(frame);
    at += 2;
  };
  /**
   * Ends the frames that end at the innermost one's `limit`, where it was
   * reached or passed, and goes on just past the `)`, the backtick or the
   * `]` that ends one there, or at the `]` of an array's subscript where
   * that is the limit. Where the reading itself would not end the frame
   * there, zsh may read the line otherwise, and it is read as zsh reads it
   * too.
   */
  const closeAtLimit = () => {
    const { limit } = frame;
    const clean = frame.closeAt === limit && at === limit && at >= frame.wordTo;
    if (!clean || frame.open > 0 || frame.quoted) zshMayDiffer = true;
    while (frame.closeAt !== limit) {
      const { capped } = frame;
      close(limit);
      if (capped) {
        at = limit;
        return;
      }
    }
    close(limit + 1);
    at = limit + 1;
  };
  /**
   * Goes past the lines of the here-documents begun in the frame on the line
   * that just ended, though not past where the frame ends. Both shells begin
   * those of another frame after a line break of that frame's own.
   */
  const skipHeres = () => {
    spend(budget, heres.length);
    const begun = heres.filter((here) => here.frame === frame);
    heres = heres.filter((here) => here.frame !== frame);
    for (const { end, tabs, joins, runner } of begun) {
      const bodyStart = at;
      let bodyEnd = at;
      let ended = false;
      while (at < frame.limit && !ended) {
        const lineStart = at;
        const line = lineFrom(command, at, joins, budget);
        ended = (tabs ? line.text.replace(/^\t+/, "") : line.text) === end;
        let start = at;
        while (tabs && command[start] === "\t") start += 1;
        at = line.end === -1 ? command.length + 1 : line.end + 1;
        // Inside `$( )`, the shell also ends one at its word with the `)` straight after it.
        if (!ended && frame.end === ")" && command.startsWith(`${end})`, start)) {
          at = start + end.length;
          ended = true;
        }
        bodyEnd = ended ? lineStart : Math.min(at, frame.limit);
      }
      // Where bash ends a `$( )` or backticks among its lines, or in the one that ends it, zsh
      // ends it past them.
      if (frame.limit < command.length && (!ended || at > frame.limit)) zshMayDiffer = true;
      const body = command.slice(bodyStart, Math.min(bodyEnd, frame.limit));
      if (body.length > 0) {
        if (runner) runLines.push(body);
        else if (joins === "odd" && mayExpandCommand(body)) hereBodies.push(body);
      }
    }
    // Where a `$( )` or backticks end, here-documents begun inside take no more lines.
    at = Math.min(at, frame.limit);
  };

  while (at < command.length) {
    spend(budget, STEPS_AT_A_STOP);
    if (at >= frame.limit) {
      closeAtLimit();
      continue;
    }
    const char = command[at] as string;
    const next = at + 1 < frame.limit ? command[at + 1] : undefined;
    if (frame.end === "}") {
      // Inside a `${ }`, only commands in `$( )`, `$[ ]`, backticks and nested `${ }` run.
      if (char === "\\") {
        if (frame.quoted) {
          if (next !== undefined && '$`"\\\n'.includes(next)) at += 1;
        } else if (next !== undefined) at += 1;
        at += 1;
      } else if (char === '"') {
        if (!frame.outerQuoted) frame.quoted = !frame.quoted;
        at += 1;
      } else if (char === "'" && !frame.quoted) {
        const quoteEnd = command.indexOf("'", at + 1);
        const stop = quoteEnd === -1 || quoteEnd >= frame.limit ? frame.limit : quoteEnd;
        spend(budget, stop - at);
        at = stop === frame.limit ? stop : stop + 1;
      } else if (char === "$" && next === "'" && !frame.quoted) {
        const quote = at + 1;
        at = Math.min(pastSingleQuote(command, quote, true, frame.limit), frame.limit);
        spend(budget, at - quote);
      } else if (char === "$" && next === "$") {
        at += 2;
      } else if (char === "$" && next === "(") {
        substitution();
      } else if (char === "$" && next === "[") {
        bracketed();
      } else if (char === "$" && next === "{") {
        braced();
      } else if (char === "`") {
        open("`", at + 1);
        at += 1;
      } else {
        at += 1;
      }
      continue;
    }
    if (frame.quoted) {
      if (char === '"') frame.quoted = false;
      else if (char === "\\" && next === "\n") at += 1;
      else if (char === "\\" && next !== undefined && '$`"\\'.includes(next)) {
        add(next);
        at += 1;
      } else if (
        char === "$" &&
        next === "$" &&
        (shell === "zsh" || !(asBefore ? "({" : "[(").includes(command[at + 2] ?? ""))
      ) {
        // Both shells read `$$` inside double quotes as one parameter too, and a `(` after it as
        // a plain character there. bash 3.2 ends the quotes past a `$[ ]` or a `$( )` after its
        // first `$`, though, as in `"$$[$(]"`, which it reads as `$` and arithmetic, and so the
        // line is read as zsh reads it too. It ends them past a `${ }` after it too, though it
        // runs the commands in it as in `"$${B:-$(…)}"`, so that is read both ways (`quirks`).
        if (shell === "bash" && command[at + 2] === "{") quirks = true;
        dollars();
        continue;
      } else if (char === "$" && next === "$") {
        zshMayDiffer = true;
        // As it expands the word, bash reads `$$[` as `$$` and a plain `[`, as in `"$$[$(…)]"`,
        // whose `$( )` runs to its own `)`, so that is read both ways (`quirks`).
        if (shell === "bash" && command[at + 2] === "[") quirks = true;
        add(char);
      } else if (char === "$" && next === "(") {
        substitution();
        continue;
      } else if (char === "$" && next === "[") {
        bracketed();
        continue;
      } else if (char === "`") open("`", at + 1);
      else if (char === "$" && next === "{") {
        braced();
        continue;
      } else add(char);
      at += 1;
      continue;
    }
    if (char === "\\") {
      if (next !== undefined && next !== "\n") {
        add(next);
        frame.quotedWord = true;
      }
      at += 2;
    } else if (char === "'" && !plainQuote()) {
      const quoteEnd = command.indexOf("'", at + 1);
      const stop = quoteEnd === -1 || quoteEnd >= frame.limit ? frame.limit : quoteEnd;
      add(command.slice(at + 1, stop));
      frame.quotedWord = true;
      at = stop === frame.limit ? stop : stop + 1;
    } else if ((char === '"' || (char === "$" && next === '"')) && !plainQuote()) {
      add("");
      frame.quoted = true;
      frame.quotedWord = true;
      at += char === "$" ? 2 : 1;
    } else if (char === "$" && next === "'" && !plainQuote()) {
      // ANSI-C quotes, decoding \xHH, octal, \u/\U, \t, \n, \', \\ and the rest. Text between
      // backslashes is taken whole, as one string, and each backslash costs a stop's steps.
      frame.quotedWord = true;
      at += 2;
      const parts: string[] = [];
      let from = at;
      while (at < frame.limit) {
        const code = command.charCodeAt(at);
        if (code === 39) break;
        if (code === 92) {
          spend(budget, STEPS_AT_A_STOP);
          parts.push(command.slice(from, at));
          const decoded = decodeAnsiEscape(command, at + 1, frame.limit);
          parts.push(decoded.text);
          at = decoded.next;
          from = at;
          continue;
        }
        at += 1;
      }
      parts.push(command.slice(from, at));
      add(parts.length === 1 ? (parts[0] as string) : parts.join(""));
      if (at < frame.limit) at += 1;
    } else if (
      char === "$" &&
      next === "$" &&
      (shell === "bash" || !"('".includes(command[at + 2] ?? ""))
    ) {
      dollars();
    } else if (char === "$" && next === "(") {
      substitution();
    } else if (char === "$" && next === "[") {
      bracketed();
    } else if (char === "$" && next === "{") {
      braced();
    } else if (char === "`") {
      if (frame.end === "`") close(at + 1);
      else open("`", at + 1);
      at += 1;
    } else if (at < frame.wordTo) {
      add(char);
      at += 1;
    } else if (char === "[" && beginsSubscript()) {
      zshMayDiffer = true;
      const end = pastPart(command, at + 1, "]", frame.limit, ends, budget);
      frame.wordTo = end === -1 ? frame.limit : end - 1;
      add(char);
      at += 1;
    } else if (char === "#" && frame.word === undefined && !inArithmetic()) {
      const lineEnd = lineFrom(command, at, frame.joins, budget).end;
      const stop = lineEnd === -1 ? command.length : lineEnd;
      const lineBreak = command.indexOf("\n", at);
      // Where bash ends a `$( )` or backticks inside the comment, zsh ends it past the comment,
      // and where bash joins its line to the next, zsh ends it at its line break in a `$( )`.
      if (stop > frame.limit || (lineBreak !== -1 && lineBreak < stop)) zshMayDiffer = true;
      at = Math.min(stop, frame.limit);
    } else if (char === "\n" && frame.group > 0) {
      add(char);
      at += 1;
    } else if (char === "\n") {
      // A line break in arithmetic begins no here-document's lines.
      const lines = !inArithmetic();
      endCommand(true);
      at += 1;
      if (lines) skipHeres();
    } else if (char === ";" || char === "|" || (char === "&" && next !== ">")) {
      const piped = char === "|" && next !== "|" && command[at - 1] !== "|";
      endCommand(!piped, piped);
      at += piped && next === "&" ? 2 : 1;
    } else if (char === "(" && frame.word !== undefined && frame.word !== "=" && shell === "zsh") {
      // zsh reads a `(` inside a word, though not the `=(` that runs a command, as part of it.
      add(char);
      frame.group += 1;
      at += 1;
    } else if (char === ")" && frame.group > 0) {
      add(char);
      frame.group -= 1;
      at += 1;
    } else if (char === "(") {
      const wordStarts = frame.word === undefined;
      // zsh reads a `(` inside a word as part of it.
      if (!wordStarts) zshMayDiffer = true;
      endCommand(true);
      frame.open += 1;
      at += 1;
      // `((` that begins a word is arithmetic when bash finds its `))`, and two subshells when it
      // does not. Inside a word it begins none.
      if (next === "(" && wordStarts) {
        const arithmetic = arithmeticEnd(at + 1);
        if (arithmetic.end === -1) at = arithmetic.resume;
        else {
          frame.open += 1;
          frame.arithmeticTo = Math.max(frame.arithmeticTo, arithmetic.end);
          at += 1;
        }
      }
    } else if (char === ")") {
      if (frame.open > 0) {
        endCommand();
        frame.open -= 1;
      } else if (frame.end === ")" && shell === "zsh") close(at + 1);
      else {
        // bash ends a `$( )` or `<( )` only where it counts its `)` (`closeAt`).
        if (frame.end === ")") zshMayDiffer = true;
        endCommand();
      }
      at += 1;
    } else if (
      (char === "<" || char === ">") &&
      next === "(" &&
      (frame.word === undefined || !inArithmetic())
    ) {
      // A process substitution, inside a word too, though in arithmetic only one that begins it.
      open(")", at + 2);
      at += 2;
    } else if (char === "<" && next === "<" && inArithmetic()) {
      // A shift, or `<<=`, which shifts and sets: no here-document begins.
      endWord();
      at += 2;
    } else if (char === "<" || char === ">" || char === "&") {
      // A redirection: a number before it is its own, and its target is no word of the command.
      // So is a `{fd}` before it after the command's first word, with or without blanks between,
      // in zsh, which sets `fd` to the file's number. bash 3.2 reads it as a word.
      const { word, quotedWord } = frame;
      const fdName =
        word === undefined
          ? frame.fdWord
          : !quotedWord && !frame.settingsOnly && isFdName(word, budget);
      frame.fdWord = false;
      if (fdName) zshMayDiffer = true;
      if (fdName && shell === "zsh" && word === undefined) {
        frame.words.pop();
        frame.again.pop();
      }
      if (word !== undefined && (/^\d+$/.test(word) || (fdName && shell === "zsh"))) dropWord();
      endWord();
      frame.redirected = true;
      if (command.startsWith("<<<", at)) {
        frame.next = "here-string";
        at += 3;
      } else if (command.startsWith("<<", at)) {
        const tabs = command[at + 2] === "-";
        frame.next = tabs ? "here-tabs" : "here";
        at += tabs ? 3 : 2;
      } else {
        frame.next = "target";
        at += 1;
        if (char === "&" && command[at] === ">") at += 1;
        // bash 3.2 reads one more `>`, `&` or `|`, as in `>>`, `>&` or `>|`. zsh reads a `>`, a
        // `&` and a `|` or `!` after a `>`, each where it is, as in `>>|`, `>>&` or `&>>!`.
        let to = at;
        if (command[to] === ">" || command[to] === "&" || command[to] === "|") to += 1;
        if (char !== "<") {
          let zshTo = at;
          if (command[zshTo] === ">") zshTo += 1;
          if (command[zshTo] === "&") zshTo += 1;
          if (command[zshTo] === "|" || command[zshTo] === "!") zshTo += 1;
          if (zshTo !== to) zshMayDiffer = true;
          if (shell === "zsh") to = zshTo;
        }
        at = to;
      }
    } else if (/\s/u.test(char)) {
      if (frame.group > 0) add(char);
      else endWord();
      at += 1;
    } else {
      add(char);
      at += 1;
    }
  }
  while (frames.length > 1) close(command.length);
  if (!hereBody) endCommand();
  return { commands, runLines, hereBodies, zshMayDiffer, quirks };
}

/** What ends a rule's command that matches every command beginning with its words. */
export const PREFIX_MARK = ":*";

/**
 * A word that can be anything once the shell expands it, as a parameter, a
 * substitution or backticks can: one that begins with `$` or a backtick,
 * quoted or not, as in `$X`, `"$SUDO"` or `$(true)`. It can be nothing, and
 * the shell then runs the word after it, with any redirection between them
 * no word of the command. It can also be a program that runs another, with
 * its own words after it, as `sudo -u bot` is, so any word after it can be
 * the program.
 */
const MAY_BE_ANYTHING = /^[$`]/;

/**
 * A rule's command read as words: an exact command, `npm test`, or a prefix,
 * `npm test:*`, whose words must be a command's first words, each the same.
 */
export interface RuleCommand {
  words: string[];
  prefix: boolean;
}

/** A rule's command as words. It has been checked as a rule's command is (`permissionRules.ts`). */
export function ruleCommandOf(command: string): RuleCommand {
  const prefix = command.endsWith(PREFIX_MARK);
  const words = (prefix ? command.slice(0, -PREFIX_MARK.length) : command).split(" ");
  return { words, prefix };
}

/**
 * Whether a command's words are what the rule's command says, word by word
 * and never as a part of one: `npm test:*` takes `npm test` and
 * `npm test --watch`, and not `npm testing`. This is how an allow rule
 * matches: strictly, every word in its place.
 */
export function wordsMatch(rule: RuleCommand, words: readonly string[]): boolean {
  if (rule.prefix ? words.length < rule.words.length : words.length !== rule.words.length) {
    return false;
  }
  return rule.words.every((word, index) => words[index] === word);
}

/** Where `wanted` is found in order in `words`, from `from` up to `to`, or -1: the index after the last. */
function inOrder(wanted: readonly string[], words: readonly string[], from: number, to: number) {
  let at = from;
  for (const word of wanted) {
    while (at < to && words[at] !== word) at += 1;
    if (at >= to) return -1;
    at += 1;
  }
  return at;
}

/**
 * Whether a word names the program `name`, as `programOf` reads it, looked
 * for in its last characters alone: a small letter is never shorter than
 * its capital, and `.exe` or `.com` takes out four, so a word whose last
 * `name.length + 5` hold no `/` names a longer program. A word many
 * thousands of characters long, as a reading of `$(` many times over makes,
 * is so matched by each rule in a time its name sets.
 */
function namesProgram(word: string, name: string): boolean {
  const reach = name.length + 5;
  const matches = (candidate: string) => {
    if (candidate.length <= reach) return programOf(candidate) === name;
    const end = candidate.slice(-reach);
    return end.includes("/") && programOf(end) === name;
  };
  if (matches(word)) return true;
  if (word.length <= name.length) return false;
  const stripped = stripExpansions(word);
  return stripped !== word && matches(stripped);
}

/** Whether the rule's command is the command that begins at `start`, read loosely. */
function looselyFrom(rule: RuleCommand, words: readonly string[], start: number): boolean {
  const [program, ...rest] = rule.words;
  if (program === undefined || !namesProgram(words[start] as string, programOf(program))) {
    return false;
  }
  // A prefix: the rest of its words in order, with any words between and after them.
  if (rule.prefix) return inOrder(rest, words, start + 1, words.length) >= 0;
  // An exact command: the same, but with nothing after its last word.
  const last = rest.at(-1);
  if (last === undefined) return words.length === start + 1;
  const end = words.length - 1;
  return (
    end > start && words[end] === last && inOrder(rest.slice(0, -1), words, start + 1, end) >= 0
  );
}

/**
 * Whether a command's words are what the rule's command says, read loosely,
 * for a deny or an ask rule, which only holds a command back:
 *
 * - The program is compared by its name alone, whatever its capitals and its
 *   folder: `rm:*` takes `RM -rf x` and `/bin/rm -rf x`, since a Mac's disk
 *   finds `RM` as `rm`.
 * - The rule's other words must follow in order, with any words between
 *   them: `git push:*` takes `git -C . push` and `git --no-pager push`, and
 *   `git push --force:*` takes `git push origin main --force`. So it also
 *   takes `git commit -m push`, which asks or denies more than it says,
 *   never less. An exact command, `git push`, takes nothing after its last
 *   word.
 * - A command that begins with a program that runs another, `sudo`, `xargs`,
 *   `env`, `bash` and the rest of `COMMAND_RUNNERS`, is read from each of
 *   its words as well: `rm:*` takes `sudo rm -rf x` and `xargs rm`.
 * - So is a command whose first word can be anything once the shell expands
 *   it (`MAY_BE_ANYTHING`): nothing, as in `$(:) 2>/dev/null git push`, or a
 *   program that runs another, as in `"$SUDO" -u bot git push`.
 *
 * `starts` is the command's `programStarts`, which a caller that matches
 * many rules against one command can work out once for all of them.
 */
export function looselyMatches(
  rule: RuleCommand,
  words: readonly string[],
  starts = programStarts(words),
): boolean {
  if (words.length === 0) return false;
  const [program, ...rest] = rule.words;
  if (program === undefined) return false;
  const name = programOf(program);
  // An exact command of one word can only be the last word.
  if (!rule.prefix && rest.length === 0) {
    return words.length <= starts && namesProgram(words.at(-1) as string, name);
  }
  // Else the first word that names the program is the one to read from: any later one has fewer
  // words after it, so it finds the rest of the rule's words only where the first does too.
  for (let start = 0; start < starts; start += 1) {
    if (namesProgram(words[start] as string, name)) return looselyFrom(rule, words, start);
  }
  return false;
}

/**
 * Whether a command begins with a runner or a word that may expand to nothing
 * or to a runner (`MAY_BE_ANYTHING`, `COMMAND_RUNNERS`, or a brace/variable
 * expansion such as `{,}` or `su${X}do`).
 */
function startsWithRunner(words: readonly string[]): boolean {
  const [first] = words;
  if (first === undefined) return false;
  if (MAY_BE_ANYTHING.test(first) || runsAnotherCommand(first)) return true;
  const stripped = stripExpansions(first);
  return stripped !== first && (stripped === "" || runsAnotherCommand(stripped));
}

/**
 * Where a command's program can be, for `looselyMatches`: in any word before
 * the one this returns. That is its first word, or any word when the first
 * runs another command or may stand for anything (`MAY_BE_ANYTHING`).
 */
export function programStarts(words: readonly string[]): number {
  if (words.length === 0) return 0;
  return startsWithRunner(words) ? words.length : 1;
}

/**
 * How many of a word's last characters `commandsByProgram` reads for the
 * program it names: enough for a name of `NAME_REACH - 5` characters, as
 * `namesProgram` reads it.
 */
const NAME_REACH = 64;

/**
 * The program a word names, as `programOf` reads it, or undefined when that
 * is more than `NAME_REACH - 5` characters long: a word whose last
 * `NAME_REACH` characters hold no `/` names a longer one (`namesProgram`).
 */
function shortProgramOf(word: string): string | undefined {
  if (word.length <= NAME_REACH) return programOf(word);
  const end = word.slice(-NAME_REACH);
  return end.includes("/") ? programOf(end) : undefined;
}

/** A command of a reading, with where its program can be (`programStarts`). */
interface PlacedCommand {
  words: readonly string[];
  starts: number;
}

/**
 * The commands of one reading of a line, each with where its program can be,
 * and for each name of a program, the commands with a word there that names
 * it, each with the first such word, from which `looselyMatches` reads it.
 * Each word there is read once for all the rules, and each rule then looks
 * only at the commands that can run its program, so 100 rules are matched in
 * a time the commands that can run theirs set, not the words of the line.
 */
export interface CommandsByProgram {
  commands: readonly PlacedCommand[];
  byName: ReadonlyMap<string, readonly { command: PlacedCommand; start: number }[]>;
}

/** The commands of a reading as `CommandsByProgram`. */
export function commandsByProgram(commands: readonly (readonly string[])[]): CommandsByProgram {
  const placed = commands.map((words) => ({ words, starts: programStarts(words) }));
  const byName = new Map<string, { command: PlacedCommand; start: number }[]>();
  const indexName = (
    name: string | undefined,
    named: Set<string>,
    command: PlacedCommand,
    start: number,
  ) => {
    if (name === undefined || named.has(name)) return;
    named.add(name);
    const found = byName.get(name);
    if (found === undefined) byName.set(name, [{ command, start }]);
    else found.push({ command, start });
  };
  for (const command of placed) {
    const named = new Set<string>();
    for (let start = 0; start < command.starts; start += 1) {
      const word = command.words[start] as string;
      indexName(shortProgramOf(word), named, command, start);
      const stripped = stripExpansions(word);
      if (stripped !== word) indexName(shortProgramOf(stripped), named, command, start);
    }
  }
  return { commands: placed, byName };
}

/**
 * Whether any command of a reading is the rule's, as `looselyMatches` says,
 * looked for among the commands that can run the rule's program alone. A
 * rule whose program's name is longer than `NAME_REACH - 5` characters is
 * matched against every command.
 */
export function looselyMatchesAny(rule: RuleCommand, read: CommandsByProgram): boolean {
  const [program, ...rest] = rule.words;
  if (program === undefined) return false;
  const name = programOf(program);
  if (name.length > NAME_REACH - 5) {
    return read.commands.some(({ words, starts }) => looselyMatches(rule, words, starts));
  }
  for (const { command, start } of read.byName.get(name) ?? []) {
    const { words, starts } = command;
    // An exact command of one word can only be the last word (`looselyMatches`).
    if (!rule.prefix && rest.length === 0) {
      if (words.length <= starts && namesProgram(words.at(-1) as string, name)) return true;
    } else if (looselyFrom(rule, words, start)) return true;
  }
  return false;
}
