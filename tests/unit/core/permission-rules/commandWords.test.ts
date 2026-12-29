import { describe, expect, test } from "vitest";

import {
  COMMAND_RUNNERS,
  commandsByProgram,
  looseCommandWords,
  looseReading,
  looselyMatches,
  looselyMatchesAny,
  folderReachesOwnFiles,
  namesOwnFiles,
  needsItsSubcommand,
  NETWORK_CLIENTS_AND_INTERPRETERS,
  MOST_STEPS,
  plainCommandWords,
  plainPath,
  programOf,
  readingBudget,
  ruleCommandOf,
  runsAnotherCommand,
  runsAProgramByOption,
  runsCodeBySubcommand,
  sendsOrRunsCode,
  shellCommandWords,
  SUBCOMMANDS_THAT_RUN_CODE,
  TooLongToRead,
  unmarkedLine,
  wordsInOrder,
  wordsMatch,
} from "@core/permission-rules/commandWords";

describe("one plain command, which an allow rule may answer", () => {
  test.each([
    ["npm test", ["npm", "test"]],
    ["npm run test:unit", ["npm", "run", "test:unit"]],
    ["npm test -- --grep=checkout", ["npm", "test", "--", "--grep=checkout"]],
    ["git log --format=%H -n 5", ["git", "log", "--format=%H", "-n", "5"]],
    ["ls ./src/core,docs", ["ls", "./src/core,docs"]],
    ["npx vitest@4 run", ["npx", "vitest@4", "run"]],
    ["make", ["make"]],
  ])("%j is the words %j", (command, words) => {
    expect(plainCommandWords(command)).toEqual(words);
  });

  test.each([
    // A second command, joined in any way a shell joins them.
    ["npm test; rm -rf build", "a semicolon"],
    ["npm test & rm -rf build", "an ampersand"],
    ["npm test | sh", "a pipe"],
    ["npm test && rm -rf build", "&&"],
    ["npm test || rm -rf build", "||"],
    ["npm test\nrm -rf build", "a line break"],
    ["npm test\r\nrm -rf build", "a carriage return"],
    // Something that runs before the words are known.
    ["npm test `rm -rf build`", "a backtick"],
    ["npm test $(rm -rf build)", "$( )"],
    ["npm test $HOME", "$VAR"],
    ["npm test ${HOME}", "${ }"],
    ["npm test $'\\x41'", "$' '"],
    // Where its output goes, or its input comes from.
    ["npm test > /etc/hosts", ">"],
    ["npm test >> notes.txt", ">>"],
    ["npm test < secrets.txt", "<"],
    ["npm test <<EOF", "a here-document"],
    ["npm test 2>&1", "a redirection of a stream"],
    // A subshell or a group.
    ["(npm test)", "a subshell"],
    ["{ npm test; }", "a group"],
    // Words the shell makes other words of.
    ["npm test *.ts", "*"],
    ["npm test file?.ts", "?"],
    ["npm test [ab].ts", "[ ]"],
    ["npm test {a,b}", "a brace expansion"],
    ["cat ~/.ssh/id_rsa", "~"],
    ["npm test !!", "! history"],
    ["^npm^rm", "^ history"],
    ["npm test # rm -rf build", "a comment"],
    ["ls =rm", "a word zsh expands"],
    // Quotes, which make where a word ends a matter of reading them.
    ['npm test "a b"', "double quotes"],
    ["npm test 'a b'", "single quotes"],
    ["npm\\ test", "a backslash"],
    // Spaces that are not single spaces between words.
    [" npm test", "a space at the start"],
    ["npm test ", "a space at the end"],
    ["npm  test", "two spaces"],
    ["npm\ttest", "a tab"],
    ["npm test", "a no-break space"],
    ["npm test", "an em space"],
    // A variable set for the command.
    ["NODE_OPTIONS=--require=./evil.js npm test", "a variable set before it"],
    ["PATH=/tmp npm test", "PATH set before it"],
    ["PATH+=:/x rm", "a value added to PATH before it"],
    ["GIT_PAGER+=./x.sh git log", "a value added to a variable before it"],
    // Letters that look like others.
    ["npm tеst", "a Cyrillic e"],
    ["nрm test", "a Cyrillic r"],
    ["npm test​", "a zero-width space"],
    ["npm test ‮rm", "a right-to-left override"],
    ["npm tést", "an accented letter"],
    ["", "nothing at all"],
  ])("%j is no plain command: %s", (command) => {
    expect(plainCommandWords(command)).toBeNull();
  });

  test("a very long command of plain words is still read word by word", () => {
    const command = `npm test ${"a ".repeat(5_000)}b`;
    expect(plainCommandWords(command)?.length).toBe(5_003);
    expect(plainCommandWords(`${command};`)).toBeNull();
  });
});

describe("every command in a line, read loosely for a deny or an ask rule", () => {
  test("each command after a separator is read on its own", () => {
    expect(looseCommandWords("cd /tmp && rm -rf build; echo done | tee log")).toEqual([
      ["cd", "/tmp"],
      ["rm", "-rf", "build"],
      ["echo", "done"],
      ["tee", "log"],
    ]);
  });

  test("a command inside $( ), backticks, a subshell or a group is read too", () => {
    expect(looseCommandWords("echo $(rm -rf build) `git push` (curl x) { wget y; }")).toEqual([
      ["echo", "$"],
      ["rm", "-rf", "build"],
      ["git", "push"],
      ["curl", "x"],
      ["wget", "y"],
    ]);
  });

  test("quotes and backslashes are taken out, as the shell takes them out", () => {
    expect(looseCommandWords(`"rm" -rf 'build' r\\m`)).toEqual([["rm", "-rf", "build", "rm"]]);
  });

  test("variables set before a command, and a !, are passed over", () => {
    expect(looseCommandWords("FORCE=1 DEBUG=x rm -rf build")).toEqual([["rm", "-rf", "build"]]);
    expect(looseCommandWords("PATH+=:/x rm x")).toEqual([["rm", "x"]]);
    expect(looseCommandWords("! git push")).toEqual([["git", "push"]]);
  });

  test("tabs, line breaks and other spaces part words, and empty commands are left out", () => {
    expect(looseCommandWords("\trm\t-rf build ;; \n")).toEqual([["rm", "-rf", "build"]]);
    expect(looseCommandWords("   ")).toEqual([]);
  });

  test("a redirection's target is not a word of the command", () => {
    expect(looseCommandWords("git push > out.txt")).toEqual([["git", "push"], ["out.txt"]]);
  });

  test("the shell's words that begin a clause are passed over, so the command after one is read", () => {
    expect(looseCommandWords("if true; then rm -rf x; else rm y; fi")).toEqual([
      ["true"],
      ["rm", "-rf", "x"],
      ["rm", "y"],
      ["fi"],
    ]);
    expect(looseCommandWords("for f in a; do rm $f; done")).toEqual([
      ["for", "f", "in", "a"],
      ["rm", "$f"],
      ["done"],
    ]);
    expect(looseCommandWords("while true; do ! FORCE=1 rm x; done")[1]).toEqual(["rm", "x"]);
    expect(looseCommandWords("until false; do git push; done")[1]).toEqual(["git", "push"]);
  });

  test("the $ of ANSI-C quoting goes with its quotes, as the shell takes it away", () => {
    expect(looseCommandWords("$'rm' -rf x")).toEqual([["rm", "-rf", "x"]]);
    expect(looseCommandWords('$"rm" -rf x')).toEqual([["rm", "-rf", "x"]]);
    // A $ that starts a variable stays: it is no word the rule can name.
    expect(looseCommandWords("rm $HOME")).toEqual([["rm", "$HOME"]]);
  });
});

describe("every command in a line, read a second time as the shell reads it", () => {
  test("a quoted word is one word, whatever marks it holds", () => {
    expect(shellCommandWords('git commit -m "fix(parser): a & b; c" --no-verify')).toEqual([
      ["git", "commit", "-m", "fix(parser): a & b; c", "--no-verify"],
    ]);
    expect(shellCommandWords("kubectl --context 'prod (eu)' delete pod x")).toEqual([
      ["kubectl", "--context", "prod (eu)", "delete", "pod", "x"],
    ]);
    expect(shellCommandWords("git commit -m 'a | b < c > d {e} `f`\ng' --no-verify")).toEqual([
      ["git", "commit", "-m", "a | b < c > d {e} `f`\ng", "--no-verify"],
    ]);
  });

  test("a backslash and a line break are taken out together", () => {
    expect(shellCommandWords("gh pr merge 12 \\\n  --squash \\\n  --admin")).toEqual([
      ["gh", "pr", "merge", "12", "--squash", "--admin"],
    ]);
    expect(shellCommandWords("gi\\\nt push")).toEqual([["git", "push"]]);
  });

  test("$( ), ${ } and backticks are part of their word, and the commands inside them are read too", () => {
    expect(shellCommandWords("git push origin $(git branch --show-current) --force")).toEqual([
      ["git", "branch", "--show-current"],
      ["git", "push", "origin", "$(git branch --show-current)", "--force"],
    ]);
    expect(shellCommandWords('git push origin "$(echo "a)b")" --force')[1]).toEqual([
      "git",
      "push",
      "origin",
      '$(echo "a)b")',
      "--force",
    ]);
    expect(shellCommandWords("git push origin HEAD:${BRANCH} --force")).toEqual([
      ["git", "push", "origin", "HEAD:${BRANCH}", "--force"],
    ]);
    expect(shellCommandWords("git push origin `git branch --show-current` --force")).toEqual([
      ["git", "branch", "--show-current"],
      ["git", "push", "origin", "`git branch --show-current`", "--force"],
    ]);
  });

  test("commands in $( ), $(( )), $[ ] and backticks inside ${ } are read, while the ${ } stays one word", () => {
    expect(shellCommandWords('echo ${B:-$(FOO="a b" git push --force)}')).toEqual([
      ["git", "push", "--force"],
      ["echo", '${B:-$(FOO="a b" git push --force)}'],
    ]);
    expect(shellCommandWords('echo "${B:-$(FOO="a b" git push --force)}"')).toEqual([
      ["git", "push", "--force"],
      ["echo", '${B:-$(FOO="a b" git push --force)}'],
    ]);
    expect(shellCommandWords("echo ${B:-`FOO='a b' git push --force`}")).toEqual([
      ["git", "push", "--force"],
      ["echo", "${B:-`FOO='a b' git push --force`}"],
    ]);
    expect(shellCommandWords('echo "${B:-`FOO="a b" git push --force`}"')).toEqual([
      ["git", "push", "--force"],
      ["echo", '${B:-`FOO="a b" git push --force`}'],
    ]);
    expect(shellCommandWords('echo ${B:-${C:-$(FOO="a b" git push --force)}}')).toEqual([
      ["git", "push", "--force"],
      ["echo", '${B:-${C:-$(FOO="a b" git push --force)}}'],
    ]);
    expect(shellCommandWords('echo "${B:-${C:-$(FOO="a b" git push --force)}}"')).toEqual([
      ["git", "push", "--force"],
      ["echo", '${B:-${C:-$(FOO="a b" git push --force)}}'],
    ]);
    // Inside double quotes, single quotes inside ${ } are plain characters and do not stop $( ) or backticks.
    expect(shellCommandWords('echo "${B:-\'$(FOO="a b" git push --force)\'}"')).toContainEqual([
      "git",
      "push",
      "--force",
    ]);
    expect(shellCommandWords('echo "${B:-\'a\'$(FOO="a b" git push --force)}"')).toContainEqual([
      "git",
      "push",
      "--force",
    ]);
    expect(shellCommandWords('echo "${B:-"a"\'$(FOO="a b" git push --force)\'}"')).toContainEqual([
      "git",
      "push",
      "--force",
    ]);
    // Outside double quotes, single quotes inside ${ } quote $( ) and backticks, while inner double quotes do not.
    expect(shellCommandWords("echo ${B:-'$(git push --force)'}")).toEqual([
      ["echo", "${B:-'$(git push --force)'}"],
    ]);
    expect(shellCommandWords("echo ${B:-$'$(git push --force)'}")).toEqual([
      ["echo", "${B:-$'$(git push --force)'}"],
    ]);
    expect(shellCommandWords("echo ${B:-\"'$(FOO=a git push --force)'\"}")).toContainEqual([
      "git",
      "push",
      "--force",
    ]);
    // Escaped substitutions inside ${ } do not run, and plain default text is not a command.
    expect(shellCommandWords('echo "${B:-\\$(git push --force)}"')).toEqual([
      ["echo", "${B:-\\$(git push --force)}"],
    ]);
    expect(shellCommandWords("echo ${B:-git push --force}")).toEqual([
      ["echo", "${B:-git push --force}"],
    ]);
    // Arithmetic and nested braces inside $( ) inside ${ } are read too.
    expect(shellCommandWords("echo ${B:-$(( $(FOO=a git push --force) ))}")).toContainEqual([
      "git",
      "push",
      "--force",
    ]);
    expect(shellCommandWords("echo ${B:-$( { FOO='a b' git push --force; } )}")).toContainEqual([
      "git",
      "push",
      "--force",
    ]);
  });

  test("more shell forms: zsh -, brace expansion, inline expansions, here-doc expansions, pipelines into shells and ANSI-C escapes", () => {
    const push = ruleCommandOf("git push:*");
    for (const command of [
      "- git push",
      "- 2>/dev/null git push",
      "{,} 2>/dev/null git push",
      "$1git push",
      "g${X}it push",
      "g$(true)it push",
      "g`true`it push",
      "g{,}it push",
      "su${X}do git push",
      'echo "${X:-$(2>x git push)}"',
      "cat <<E\n$(2>x git push)\nE",
      "cat <<-E\n\t${X:-$(2>x git push)}\n\tE",
      "echo 'git push' | bash",
      "echo git push | sh",
      "printf '%s\\n' 'git push' | zsh",
      "echo 'git push' | tee out | bash",
      "cat <<E | bash\ngit push\nE",
      "bash <<E\ngit push\nE",
      "bash <<'E'\ngit push\nE",
      "bash <<< 'git push'",
      "$'\\x73udo' git push",
      "$'\\163udo' git push",
      "$'\\u0073udo' git push",
      "eval $'git\\tpush'",
      "$'\\x67it' push",
    ]) {
      const read = shellCommandWords(command);
      expect(
        read.some((words) => looselyMatches(push, words)),
        command,
      ).toBe(true);
    }
    // Quoted here-document for a non-runner does not expand $( ), and piping into a non-runner does not execute its input.
    for (const safe of [
      "cat <<'E'\n$(2>x git push)\nE",
      "echo 'git push' | grep push",
      "echo - git push",
      "echo g${X}it push",
    ]) {
      const read = shellCommandWords(safe);
      expect(
        read.some((words) => looselyMatches(push, words)),
        safe,
      ).toBe(false);
    }
  });

  test("a redirection, its number and its target are passed over", () => {
    for (const command of [
      "git push > push.log --force",
      "git push 2>&1 --force",
      "git push 2>/dev/null --force",
      "git push &>push.log --force",
      "git push &>>push.log --force",
      "git push >&2 --force",
      "git push >|push.log --force",
      "git push <<<yes --force",
      "2>/dev/null git push --force",
    ]) {
      expect(shellCommandWords(command), command).toEqual([["git", "push", "--force"]]);
    }
  });

  test("a first word that begins with $ or a backtick, which may expand to nothing, leaves the program to any word after it, past redirections", () => {
    const force = ruleCommandOf("git push --force:*");
    for (const command of [
      "$(true) 2>/dev/null git push --force",
      "$(true) </dev/null git push --force",
      "`true` 2>/dev/null git push --force",
      "`true`<<E git push --force\nE",
      "x=1 $(true) 2>/dev/null git push --force",
      "$(true) $X 2>&1 ${X#a} &>log git push --force",
      "$X <<-E git push --force\n\tE",
      '"$@" <<<word git push --force',
      "${X:-$Y}${Z} >>log git push --force",
      "$1$@`true` 3>&- git push --force",
      "$! 2>/dev/null git push --force",
      // bash 3.2 drops quotes that hold nothing beside a "$@" with no arguments too.
      '"$@""" 2>/dev/null git push --force',
      "echo; $(: x) 2>/dev/null git push --force",
      "if true; then `true` 2>&1 git push --force; fi",
      "$(true) 2>/dev/null bash -c 'git push --force'",
      // zsh reads its flags, every digit, a [ ] and modifiers after it as part of the parameter,
      // and a {fd} before a redirection, after the first word, as part of the redirection.
      "$=X 2>/dev/null git push --force",
      "$12 2>/dev/null git push --force",
      "$X[1] 2>/dev/null git push --force",
      "$X:t 2>/dev/null git push --force",
      "$1:gs/a/b/:l <<<w git push --force",
      "$(true) {fd}>/dev/null git push --force",
      "$(true) {fd} >/dev/null git push --force",
      // zsh's redirections that append, clobber or take both outputs, with a number before or not.
      "$(true) >>|log git push --force",
      "$(true) >&|log git push --force",
      "$(true) >>&log git push --force",
      "$(true) >>&|log git push --force",
      "$(true) >>&!log git push --force",
      "$(true) &>>|log git push --force",
      "$(true) 2>>|log git push --force",
      "$(true) 2>&|log git push --force",
      "$(true) >! log git push --force",
      "$(true) >>& log git push --force",
      // zsh's :s takes any delimiter, the last of them left out at the end of the word, and an
      // :s or :e after :h may empty again the . that :h makes of an empty value.
      "$X:s,a,b, git push --force",
      "$X:gs.a.b. 2>/dev/null git push --force",
      "$X:s{a{b{ 2>/dev/null git push --force",
      "$X:s/a/]=1 git push --force",
      "$X:s/a/b]/ 2>/dev/null git push --force",
      "$X:h:s/.// 2>/dev/null git push --force",
      "$X:h:e 2>/dev/null git push --force",
      // An :s with nothing to replace takes what an earlier one on the line replaced.
      "$X:s,a,b, $X:s//b/ 2>/dev/null git push --force",
      "echo ${X:s/a/b/}; $X:s//c/ 2>/dev/null git push --force",
      // Quotes that hold every argument changed, or every argument beside what may be empty,
      // and in bash 3.2 any quotes that may hold nothing beside them.
      '"${@:2}" 2>/dev/null git push --force',
      '"${@#x}" 2>/dev/null git push --force',
      '"${@/a/b}" 2>/dev/null git push --force',
      '"${X[@]%x}" 2>/dev/null git push --force',
      '"${@:+x}" 2>/dev/null git push --force',
      '"$X$@" 2>/dev/null git push --force',
      '"$X""$@" 2>/dev/null git push --force',
      '"$argv[@]" 2>/dev/null git push --force',
      '"${@-x}" 2>/dev/null git push --force',
      // zsh keeps no word that empty ANSI-C quotes begin before a $ or a backtick.
      "$''$G git push --force",
      "$''`true` 2>/dev/null git push --force",
      // bash splits a value of only blanks into no word, a default's value or not.
      "X=' '; ${X:-y} 2>/dev/null git push --force",
      "${X:=y} 2>/dev/null git push --force",
      '${X:-""} 2>/dev/null git push --force',
    ]) {
      const commands = shellCommandWords(command);
      expect(
        commands.some((words) => looselyMatches(force, words)),
        command,
      ).toBe(true);
    }
  });

  test("a {fd} before a redirection after the first word, and zsh's redirections that append, clobber or take both outputs, are passed over with their target", () => {
    for (const command of [
      "git push {fd}>/dev/null --force",
      "git push {fd} >/dev/null --force",
      "git push >>|log --force",
      "git push >&|log --force",
      "git push >>&log --force",
      "git push >>&|log --force",
      "git push >>&!log --force",
      "git push &>>|log --force",
      "git push 2>>|log --force",
      "git push 2>&|log --force",
      "git push >! log --force",
      "git push >>& log --force",
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("a first word that begins with neither $ nor a backtick stays the program", () => {
    const force = ruleCommandOf("git push --force:*");
    for (const command of [
      // Where it is the first word, a {fd} is a word in zsh too, and in bash 3.2 always.
      "{fd}>/dev/null git push --force",
      "{fd} >/dev/null git push --force",
      // A file's name, and quotes that hold something beside every argument.
      "<(true) 2>/dev/null git push --force",
      '"x$@" 2>/dev/null git push --force',
    ]) {
      const commands = shellCommandWords(command);
      expect(
        commands.some((words) => looselyMatches(force, words)),
        command,
      ).toBe(false);
    }
    expect(shellCommandWords("$(git status)")).toEqual([["git", "status"], ["$(git status)"]]);
  });

  test("a here-document's lines and a comment are passed over", () => {
    const message = "fix(parser): drop it\n\nDon't keep the (old) path.";
    expect(
      shellCommandWords(`git commit -m "$(cat <<'EOF'\n${message}\nEOF\n)" --no-verify`).at(-1),
    ).toEqual(["git", "commit", "-m", `$(cat <<'EOF'\n${message}\nEOF\n)`, "--no-verify"]);
    expect(
      shellCommandWords(`git commit -m "$(cat <<EOF\n${message}\nEOF)" --no-verify`).at(-1),
    ).toEqual(["git", "commit", "-m", `$(cat <<EOF\n${message}\nEOF)`, "--no-verify"]);
    expect(shellCommandWords("cat <<-END > notes.txt\n\tx; y\n\tEND\ngit push --force")).toEqual([
      ["cat"],
      ["git", "push", "--force"],
    ]);
    expect(shellCommandWords("# don't push\ngit push --force # (now)")).toEqual([
      ["git", "push", "--force"],
    ]);
  });

  test("a backslash and a line break join a comment in $( ) and a here-document's line to the next, as bash joins them", () => {
    for (const command of [
      // The ` is in the comment, so no backticks begin before the quoted ones.
      "x=$(: #\\\n`\n) && echo \"`FOO='a b' git push --force`\"",
      // The first EOF is joined to the line before it, so it does not end the here-document.
      ": <<EOF\nx \\\nEOF\n`\nEOF\necho \"`FOO='a b' git push --force`\"",
      // A backslash escaped by another joins nothing, nor one in a here-document whose end is quoted.
      ': <<EOF\nx \\\\\nEOF\nFOO="a b" git push --force',
      ": <<'EOF'\nx \\\nEOF\nFOO=\"a b\" git push --force",
      'echo `: # \\\\\nFOO="a b" git push --force`',
      "echo \"`: # \\\\\nFOO='a b' git push --force`\"",
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("a comment in $( ) that bash joins to the next line is read as zsh ends it too, at its line break", () => {
    // zsh runs each of these, and bash does not.
    for (const command of [
      "echo $( # \\\nFOO='a b' git push --force\n)",
      'echo $(;#\\\nFOO="a b" git push --force\n)',
      "echo \"$( : |# \\\nFOO='a b' git push --force\n)\"",
      // In backticks with no end, no line is joined.
      '((`# \\\nFOO="a b" git push --force\n\n\tE\n;E)',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
    // A # after a backslash and a line break, which bash takes out, follows what was before them.
    expect(
      shellCommandWords('$(: <<E\n$$[##\\\n# \\\nE); FOO="a b" git push --force\n'),
    ).toContainEqual(["git", "push", "--force"]);
  });

  test("a here-document begun inside $( ), backticks or <( ) that close on its line takes no lines after it", () => {
    for (const command of [
      'echo $(echo <<EOF)\nFOO="a b" git push --force\nEOF',
      'echo "$(cat <<EOF)"\nFOO="a b" git push --force\nEOF',
      'echo `cat <<EOF`\nFOO="a b" git push --force\nEOF',
      'cat <(cat <<EOF)\nFOO="a b" git push --force\nEOF',
      'x=1; echo $(( 1 )<<2 )\nFOO="a b" git push --force',
      'echo "${B:-{}$(cat <<EOF)}"\nFOO="a b" git push --force\nEOF',
      // Inside a word, <( and >( still begin a process substitution, which is part of the word.
      "echo x<(<<E)\nFOO='a b' git push --force",
      "echo x>(<<E)\nFOO='a b' git push --force",
      "` #` \\`<(<<E)\nFOO='a b' git push --force",
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
    expect(shellCommandWords("cat x<(echo hi) y")).toEqual([
      ["echo", "hi"],
      ["cat", "x<(echo hi)", "y"],
    ]);
    expect(shellCommandWords("echo $(cat <<EOF) <<END\ngit push\nEND\ngit status")).toEqual([
      ["cat"],
      ["echo", "$(cat <<EOF)"],
      ["git", "status"],
    ]);
  });

  test("a here-document's lines begin after a line break outside $( ), $[ ], backticks and arithmetic begun after it", () => {
    for (const command of [
      ": <<EOF; echo \"$[\n1]\"; FOO='a b' git push --force\nEOF",
      ": <<EOF; echo $[\n1]; FOO='a b' git push --force\nEOF",
      ": <<EOF; (( x =\n1 )); FOO='a b' git push --force\nEOF",
      ': <<EOF; echo `:\n1`\nit\'s\nEOF\nFOO="a b" git push --force',
      ': <<EOF; echo $(:\n1)\nit\'s\nEOF\nFOO="a b" git push --force',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("in arithmetic, << shifts and # begins no comment, so neither passes over what follows", () => {
    for (const command of [
      'echo $((1<<2))\nFOO="a b" git push --force',
      'echo "$((1<<2))"\nFOO="a b" git push --force',
      'echo $(( (1 << 2) + 1 ))\nFOO="a b" git push --force',
      '((x = 1 << 3))\nFOO="a b" git push --force',
      '(( x <<= 1 ))\nFOO="a b" git push --force',
      'for ((i = 1; i << 2; i++)); do\nFOO="a b" git push --force\ndone',
      '(( #x )); FOO="a b" git push --force',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("in $[ ], the older form of arithmetic, << shifts, and the commands inside are read", () => {
    for (const command of [
      'echo $[1<<2]\nFOO="a b" git push --force',
      'echo "$[1<<2]"\nFOO="a b" git push --force',
      'x=$[ (1 << 2) + a[1] ]\nFOO="a b" git push --force',
      'echo "${B:-$[1<<2]}"\nFOO="a b" git push --force',
      'echo $[ $(FOO="a b" git push --force) + 1 ]',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
    expect(shellCommandWords("echo $[1<<2] x")).toContainEqual(["echo", "$[1<<2]", "x"]);
    // Outside double quotes bash reads $$ as one parameter, and the [ after it begins no $[ ].
    for (const command of [
      "$$[x; <<E\"y\"]} FOO='a b' git push --force\nE",
      "echo $$[x; <<E]} FOO='a b' git push --force\nE",
      "echo \"$$[x]\"; FOO='a b' git push --force",
      // zsh runs these, reading a { } or [ ] after $$ as part of its word, and bash does not.
      'echo $${B:- #{ }}; FOO="a b" git push --force',
      '$$[$${ #]=1<<-E$$& FOO="a b" git push --force\nx\n\tE\nx',
      '$$[\\\n #$${$()]<<E$$[]; FOO="a b" git push --force\n# \\\n#$$(',
      // In the [ ] after $$, which zsh reads as arithmetic, a quote is a plain character.
      "$$[\" #]]=1|FOO='a b' git push --force ",
      "<<'E'$$[']((; FOO=\"a b\" git push --force ",
      // zsh reads a ( ) after $$ as part of its word too, and the zsh reading as a $( ).
      '$$(( #\\\\\\\n<<-E\n)); FOO="a b" git push --force\\\n',
      '<<E$$(\n)<<-E; FOO="a b" git push --force\n$${\nE\n',
      '<<E]=1$$(;)`# \\\n)$[a[` FOO="a b" git push --force',
      // zsh reads $$' as $ and the $' of ANSI-C quotes, in which \' is a quote kept.
      "echo $$'\\'' ; FOO='a b' git push --force",
      "$$'\\''\nFOO=\"a b\" git push --force",
      "x=$$'\\''\nFOO='a b' git push --force",
      // Inside double quotes both shells read $$ as one parameter, and the ( after it as a plain
      // character, and bash a { after it too.
      "echo \"$$(\"; FOO='a b' git push --force",
      '"$$("`"`& FOO=\'a b\' git push --force\n #',
      "echo \"$${B:-$(FOO='a b' git push --force)}\"",
      // bash 3.2 ends the quotes past a $[ ] or a $( ) after the first $ of $$, though.
      "\"$$[$(]\"]=1\nFOO='a b' git push --force",
      "echo \"$$[$(FOO='a b' git push --force)]\"",
      'x="${B%{}$$((\\\n)}"FOO\'="\\\n)a b" git push --force',
      // And past a ${ } too, whose commands it runs as part of $$ and the text after it.
      'echo "$${B:-$((\\\\\n\n)}"; FOO="a b" git push --fo\nE\nrce; FOO="a b" git push --force',
      'echo "$${B:-$(()}"; FOO="a b" git push --forc\ne; FOO=\'a b\' git push --force',
      "echo $${B:-$$'\\''}'}'; FOO='a b' git push --force",
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("in an array's subscript where a variable can be set, << shifts and a space ends no word", () => {
    for (const command of [
      'a[1<<2]=7\nFOO="a b" git push --force',
      'a[1<<2]+=7\nFOO="a b" git push --force',
      'x=1 a[1<<2]=7 echo hi\nFOO="a b" git push --force',
      'if true; then a[1<<2]=7; fi\nFOO="a b" git push --force',
      "a[$(git push --force)]=1",
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
    expect(shellCommandWords("a[1 << 2]=7 git push --force")).toContainEqual([
      "git",
      "push",
      "--force",
    ]);
    // Elsewhere bash reads `[` as a plain character, and `<<` begins a here-document.
    expect(shellCommandWords("echo a[1<<2]\ngit push\n2]\ngit status")).toEqual([
      ["echo", "a[1"],
      ["git", "status"],
    ]);
  });

  test("a $( ), ${ } or backticks in an array's subscript or $[ ] end at the ] where bash ends it", () => {
    for (const command of [
      "a[$(]=`\"`FOO='a b' git push --force",
      'a[${${"}"}]= git push --force',
      "'';a[${`}`]&FOO='a b' git push --force",
      '$[""\'`\'$(#\\\']|FOO="a b" git push --force',
      'echo $[ $(: #] | FOO="a b" git push --force',
      'echo "$[ `:]` ]"; FOO="a b" git push --force',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("after a redirection, bash reads no array's subscript, and [ is a plain character", () => {
    expect(
      shellCommandWords('2>/dev/null a[1 "${B:-\'}"\'}"; FOO="a b" git push --force; echo ]'),
    ).toContainEqual(["git", "push", "--force"]);
    for (const command of [
      ">/dev/null a[1<<2]=7\ngit push\n2]=7\ngit status",
      "x=1 2>&1 a[1<<2]=7\ngit push\n2]=7\ngit status",
    ]) {
      expect(shellCommandWords(command), command).toEqual([["a[1"], ["git", "status"]]);
    }
  });

  test("after time or time -p, where bash takes it as its own word, an array's subscript is read to its ]", () => {
    for (const command of [
      'time a[1<<2]=7\nFOO="a b" git push --force',
      'time -p a[1<<2]=7\nFOO="a b" git push --force',
      '{ time a[1<<2]=7; }\nFOO="a b" git push --force',
      'true && time a[1<<2]=7\nFOO="a b" git push --force',
      'if :; then time ! a[1<<2]=7; fi\nFOO="a b" git push --force',
      'time x=1 a[1<<2]=7\nFOO="a b" git push --force',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
    // After a variable set, a | or another time, time is a program's name, and [ a plain character.
    for (const [command, words] of [
      ["x=1 time a[1<<2]=7\ngit push\n2]=7\ngit status", [["time", "a[1"]]],
      ["true | time a[1<<2]=7\ngit push\n2]=7\ngit status", [["true"], ["time", "a[1"]]],
      ["time time a[1<<2]=7\ngit push\n2]=7\ngit status", [["time", "time", "a[1"]]],
    ] as const) {
      expect(shellCommandWords(command), command).toEqual([...words, ["git", "status"]]);
    }
  });

  test("arithmetic that zsh ends past a ) in ${ } or $( ), or a case pattern there, is read as arithmetic too", () => {
    for (const command of [
      'x=1; (( y = ${x%)} << 2 ))\nFOO="a b" git push --force',
      'x=1; echo "$(( ${x%)} << 2 ))"\nFOO="a b" git push --force',
      'echo $(( $(case 1 in 1) echo 1;; esac) << 2 ))\nFOO="a b" git push --force',
      'echo $(( $(echo ${x%)}) << 2 ))\nFOO="a b" git push --force',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("a case after then, do, { or another of the shell's words that begin a command has patterns too", () => {
    // zsh runs each of these, and bash, which counts the ( in ${x:-((}, does not.
    for (const command of [
      'x=0; echo $(( $(if true; then case 1 in 1) echo 1;; esac; fi) << 2${x:-((}\n))\nFOO="a b" git push --force',
      'x=0; echo $(( $({ case 1 in 1) echo 1;; esac; }) << 2${x:-((}\n))\nFOO="a b" git push --force',
      'x=0; echo $(( $(if ! { case 1 in 1) echo 1;; esac; }; then :; fi) << 2${x:-((}\n))\nFOO="a b" git push --force',
      'x=0; echo $(( $(while true; do case 1 in 1) echo 1; break;; esac; done) << 2${x:-((}\n))\nFOO="a b" git push --force',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("a quote in arithmetic, a plain character to zsh, does not run to the end of the line", () => {
    for (const command of [
      'x=1; (( y = 1 \' )); FOO="a b" git push --force',
      'x=1; (( y = " << 2 )); FOO=a\\ b git push --force',
      'x=1; (( y = $\' << 2 ))\nFOO="a b" git push --force',
      'echo "${B:-a\'b$(("))}" && FOO="a b" git push --force',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("a ( inside a word, which zsh reads as part of it, begins no arithmetic and no comment", () => {
    // zsh runs each of these, and bash does not.
    for (const command of [
      'a[((& FOO="a b" git push --force  #\'))',
      ': <<E(a #b) ; FOO="a b" git push --force',
      '<<-E(($$\\\\\\\n] #; FOO="a b" git push --force\na[#))E) ',
      // A line break there is part of the word too, and ;, & or | ends it.
      '<<-E((]:\n\tE\na[((; FOO="a b" git push --force ',
      'a[<<-E(\n\tE\n&FOO="a b" git push --force ',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("a here-document still begins inside $( ) in arithmetic, after the arithmetic, and in (( or $(( with no )) to end it, which are subshells", () => {
    for (const command of [
      "echo $(($(cat <<EOF\ngit push\nEOF\n) + 1))",
      "((x = 1 << 3)); cat <<EOF\ngit push\nEOF",
      "( ((x << 1)); cat <<EOF\ngit push\nEOF\n)",
      "x=$((cat <<EOF\ngit push\nEOF\n) | wc -l)",
      "((cat <<EOF\ngit push\nEOF\n) )",
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["cat"]);
      expect(shellCommandWords(command), command).not.toContainEqual(["git", "push"]);
    }
    expect(shellCommandWords('((<<EOF FOO="a b" git push --force) )\nx\nEOF')).toEqual([
      ["git", "push", "--force"],
    ]);
  });

  test("where zsh finds a $(( is no arithmetic, it reads on past the backslashes and line breaks it took out", () => {
    for (const command of [
      // zsh reads the $( ) again from two characters further on for each one, here from the line
      // break, so it ends at the first ).
      'echo "$((\\\n)"; FOO="a b" git push --force',
      'echo "$((\\\n:)"; FOO="a b" git push --force',
      'echo "$((x\\\ny\\\n)"; FOO="a b" git push --force',
      'echo "${B%{}$((\\\n)}"; FOO="a b" git push --force',
      'x="${B%{}$((&\\\n)}"FOO="a b" git push --force',
      // zsh reads a backslash and a line break between $( and a second ( as nothing.
      'x="${B%{}$(\\\n(\\\n)}"FOO="a b" git push --force',
      'echo "$(\\\n(\\\n)"; FOO="a b" git push --force',
      // A ] too many makes it no arithmetic to zsh, which then reads a # after the ( as a comment.
      "echo \"x$((#]))\nFOO='a b' git push --force\n))\"",
      'echo "$((#] <<E|#))\nFOO="a b" git push --force\n<<EE))"',
      'echo "$((#]\\\nFOO="a b" git push --force\n))"',
      "(( ${B:-{}]\n{}))#} )) | FOO='a b' git push --force",
      '(( ${B:-){}]))(#(} )); FOO="a b" git push --force',
      // zsh counts the brackets of the ( ) inside arithmetic with its own: a ] too many there, or
      // after a [ that one closes, makes it no arithmetic, and a [ there opens one for after it.
      "echo \"x$((#(]) ))\nFOO='a b' git push --force\n))\"",
      "echo \"x$((#[(]) ] ))\nFOO='a b' git push --force\n))\"",
      '(( (a[) ]\' ))\nFOO="a b" git push --force',
      // Where those rules change the zsh reading, the line is read without them too: here the
      // (( is no arithmetic but a here-document's word, which this reading does not read so.
      '<<-((E(($$\\\\\\\n] #; FOO="a b" git push --force\na[#))E) ',
      "((# \\\n; {\n`; $(\"`#\" '`\"; $[`] (\\' #\n})))) & FOO='a b' git push --force",
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
    // A [ in the ( ) and the ] after it are one pair, so this is arithmetic to zsh, as to bash.
    expect(
      shellCommandWords("echo \"x$(((#[)]))\nFOO='a b' git push --force\n))\""),
    ).not.toContainEqual(["git", "push", "--force"]);
  });

  test("a } quoted, escaped or in a substitution does not end ${ }, and a { alone opens no other", () => {
    for (const [command, word] of [
      ['echo ${B:-"}"}', '${B:-"}"}'],
      ["echo ${B:-'}'}", "${B:-'}'}"],
      ['echo "${B:-"}"}"', '${B:-"}"}'],
      ["echo \"${B:-'}'}\"", "${B:-'}'}"],
      ["echo ${B:-\\}}", "${B:-\\}}"],
      ['echo ${B:-${C:-"}"}}', '${B:-${C:-"}"}}'],
      ["echo ${B:-$'\\'}'}", "${B:-$'\\'}'}"],
      ['echo "${B:-{a}"', "${B:-{a}"],
    ]) {
      expect(shellCommandWords(`${command}\nFOO="a b" git push --force`), command).toEqual([
        ["echo", word],
        ["git", "push", "--force"],
      ]);
    }
    for (const [command, word] of [
      ["echo ${B:-`echo }`}", "${B:-`echo }`}"],
      ["echo ${B:-$(echo '}')}", "${B:-$(echo '}')}"],
    ]) {
      expect(shellCommandWords(`${command}\nFOO="a b" git push --force`), command).toEqual([
        ["echo", "}"],
        ["echo", word],
        ["git", "push", "--force"],
      ]);
    }
    // Outside double quotes, zsh counts the {, and the line is read that way too.
    const open = shellCommandWords('echo ${B:-{a}\nFOO="a b" git push --force');
    expect(open).toContainEqual(["echo", "${B:-{a}"]);
    expect(open).toContainEqual(["git", "push", "--force"]);
  });

  test("a { in ${ } outside double quotes opens a pair of braces to zsh, which a } then ends", () => {
    for (const command of [
      'x=${B:-{} #}; FOO="a b" git push --force',
      'echo ${B:-{} #}; FOO="a b" git push --force',
      'echo ${B:-{} <<E}\nFOO="a b" git push --force',
      'echo ${B:-{}<<:}\nFOO="a b" git push --force',
      "x=${B:-{} echo }y git push --force",
      'echo ${B:-${C:-{} #}}; FOO="a b" git push --force',
      // Inside double quotes zsh does not count it, and bash does not run this one.
      'echo "${B:-{\'}"; FOO="a b" git push --force',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("zsh passes over a comment and a here-document's lines in a $( ) inside ${ } or arithmetic", () => {
    // zsh runs each of these, and bash does not.
    for (const command of [
      ": ${B:-$(: # \"\n)}; FOO='a b' git push --force",
      "echo \"${B:-$(: <<EOF\nit's\nEOF\n)}\"; FOO='a b' git push --force",
      "(( ${B:-$(: # `\n)} )); FOO='a b' git push --force",
      ": ${B:-$(: # '\n)}; FOO='a b' git push --force; : '}'",
      ": ${B:-$(:;# '\n)}; FOO='a b' git push --force; : '}'",
      ": ${B:-$(: <<-'E'\n\tit's\n\tE\n)}; FOO='a b' git push --force; : '}'",
      ": ${B:-$( (: <<E) \nit's\nE\n)}; FOO='a b' git push --force; : '}'",
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
    // In arithmetic there, and in a word after (, a # begins no comment.
    for (const command of [
      "echo \"${B:-it's $( (( # 1 )) )}\"; FOO='a b' git push --force",
      "echo \"${B:-it's $( ((1 # 2)) )}\"; FOO='a b' git push --force",
      "echo \"${B:-it's $( ((x)) && echo (# ) )}\"; FOO='a b' git push --force",
      "\"${B:-$'case x in x) \\`$;; esac]]'; $($(: <<E\n\\'\n$'\nE\n)(( # )))}\"\\); FOO='a b' git push --force",
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
    // A line of them many times over is read without running out of stack, all of it.
    const unbounded = { left: Number.POSITIVE_INFINITY };
    expect(() => shellCommandWords("${B:-$( ((".repeat(3000), unbounded)).not.toThrow();
  });

  test("where zsh would find no end to a ${ }, the zsh reading reads on past its ${", () => {
    // zsh runs this one, and bash does not.
    expect(
      shellCommandWords(
        '${B:-$(("\n<(;;))#") # #"#\nx)) $[(#<<E)]esac}\nFOO=\'a b\' git push --force',
      ),
    ).toContainEqual(["git", "push", "--force"]);
  });

  test("a quote in ${ } inside double quotes is read both as bash takes it and as zsh, a plain character", () => {
    for (const command of [
      'echo "${B:-it\'s}"; FOO="a b" git push --force',
      'echo "${MSG:-don\'t know}"\nFOO="a b" git push --force',
      'echo "${B:-don\'t}" && FOO="a b" git push --force && echo "won\'t"',
      'echo "${B:-${C:-it\'s}}"; FOO="a b" git push --force',
      'echo "${x:-\'}"; FOO="a b" git push --force; echo "\'}"',
      'echo "${x:-$\'}"; FOO="a b" git push --force; echo "\'}"',
      // bash runs this one, and zsh does not.
      'echo "${B:-\'}"\'}"; FOO="a b" git push --force',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
  });

  test("a $( ) or <( ) ends at the ) where bash ends it by counting parentheses, though that ) is in $[ ], ${ } or a here-document", () => {
    for (const command of [
      'x=$(: $[)] FOO="a b" git push --force',
      'echo "$(: $[)]"; FOO="a b" git push --force',
      'echo "$(: ${B:-)it\'s})"; FOO="a b" git push --force',
      'cat <(: $[)] ; FOO="a b" git push --force',
      'echo $(cat <<EOF\n)\nFOO="a b" git push --force\nEOF\n)',
      // A # after a space begins a comment that hides a ), and one after ; does not.
      'echo $(echo a # )\ncat <<EOF\nx\nEOF)\nFOO="a b" git push --force',
      'echo $(echo a;# )\nFOO="a b" git push --force\n)',
      // In double quotes bash ends it there as it reads the line, and again, with its comments,
      // as it expands the word, and runs the text to that end.
      "echo \"$(( # }))\nFOO='a b' git push --force\n)\n\tE)\"",
      "echo \"$((x # ))\nFOO='a b' git push --force\n)\n)\"",
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
    expect(shellCommandWords('echo $(echo a;# )\nFOO="a b" git push --force\n)')).toContainEqual([
      "echo",
      "$(echo a;# )",
    ]);
    expect(shellCommandWords("echo $(echo $[1+(2)])")).toContainEqual(["echo", "$[1+(2)]"]);
  });

  test("where bash ends a $( ) inside a comment or a here-document's lines, the line is read as zsh ends it too", () => {
    // bash ends each $( ) at the ) after 1, and zsh past the comment or the here-document.
    for (const command of [
      "msg=$(cat <<'EOF'\nFix two bugs:\n1) don't drop words\nEOF\n)\nFOO=\"a b\" git push --force",
      'echo $(:;# 1) don\'t\nFOO="a b" git push --force\n)',
      "echo \"$(\n  # 1) push the branch\n  FOO='a b' git push --force\n)\"",
      // bash ends this one at the ) of the line that ends the here-document.
      "echo \"$( <<E\\)\nE)\nFOO='a b' git push --force\n\n)\"",
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
    // Inside double quotes bash ends the $( ) at its first ) and the quotes at the next ", and runs
    // the line after them, though when it runs the $( ) the # begins a comment.
    expect(
      shellCommandWords('echo "$(: # )\n"\nFOO="a b" git push --force; echo "b)"'),
    ).toContainEqual(["git", "push", "--force"]);
  });

  test("backticks end at the next backtick not escaped, whatever is left open inside", () => {
    for (const command of [
      'x=`: echo "${B:-"}"` & FOO="a b" git push --force',
      'x=`: ${B:-\'}`\nFOO="a b" git push --force',
      'x=`: $[`] FOO="a b" git push --force',
      'echo `echo a # x`; FOO="a b" git push --force',
      'echo "`: a["]+=7`"\nFOO="a b" git push --force',
      'echo `: <<EOF\nx`\nFOO="a b" git push --force\nEOF',
      'echo `echo $(echo a`; FOO="a b" git push --force',
    ]) {
      expect(shellCommandWords(command), command).toContainEqual(["git", "push", "--force"]);
    }
    expect(shellCommandWords("echo `echo \\`date\\``; git status")).toEqual([
      ["echo", "`date`"],
      ["echo", "`echo \\`date\\``"],
      ["git", "status"],
    ]);
  });

  test("variables set before a command are passed over, quoted, added to or indexed", () => {
    expect(shellCommandWords('GIT_SSH_COMMAND="ssh -i key" git push')).toEqual([["git", "push"]]);
    expect(shellCommandWords("PATH+=:/opt/bin A[1]=x rm -rf dist")).toEqual([
      ["rm", "-rf", "dist"],
    ]);
    expect(shellCommandWords("{ rm x; }")).toEqual([["rm", "x"]]);
  });

  test("an unclosed quote runs to the end", () => {
    expect(shellCommandWords('echo "a; git push --force')).toEqual([
      ["echo", "a; git push --force"],
    ]);
    expect(shellCommandWords("echo $(git push")).toEqual([
      ["git", "push"],
      ["echo", "$(git push"],
    ]);
  });

  test("a substitution read already stands as $() in a word read again as a line", () => {
    expect(shellCommandWords('sudo "rm -rf $(pwd)/dist"')).toEqual([
      ["pwd"],
      ["sudo", "rm -rf $(pwd)/dist"],
      ["rm", "-rf", "$()/dist"],
    ]);
  });

  test("a quoted word after a program that runs another is read as a line too", () => {
    expect(shellCommandWords(`bash -c 'git commit -m "fix(x)" --no-verify'`)).toContainEqual([
      "git",
      "commit",
      "-m",
      "fix(x)",
      "--no-verify",
    ]);
  });
});

describe("a deny or an ask rule's command, matched loosely, which only holds more back", () => {
  /** As `holdsBack` in ruleDecision.ts: a command of either reading. */
  const matches = (rule: string, command: string) =>
    [...looseCommandWords(command), ...shellCommandWords(command)].some((words) =>
      looselyMatches(ruleCommandOf(rule), words),
    );

  const heldBack: [string, string][] = [
    ["git push:*", "git push origin"],
    // An option before the rule's words, or between them.
    ["git push:*", "git -C . push origin"],
    ["git push:*", "git --no-pager push"],
    ["git push:*", "git -c core.sshCommand=touch push"],
    ["git push --force:*", "git push origin main --force"],
    ["git push --force:*", "git push --force"],
    // The program by its name, whatever its capitals or its folder.
    ["rm:*", "RM -rf x"],
    ["rm:*", "Rm -rf x"],
    ["rm:*", "/bin/rm -rf x"],
    ["rm:*", "./rm x"],
    // A program that runs another, before it.
    ["rm:*", "time rm x"],
    ["rm:*", "time -p rm x"],
    ["rm:*", "sudo rm -rf x"],
    ["rm:*", "sudo -u root rm -rf x"],
    ["rm:*", "env FOO=1 rm x"],
    ["rm:*", "nohup nice -n 5 rm x"],
    ["rm:*", "ls | xargs rm"],
    ["rm:*", "xargs -0 /bin/RM"],
    ["rm:*", "bash -c 'rm -rf x'"],
    ["rm:*", 'zsh -c "rm -rf x"'],
    ["rm:*", "eval rm -rf x"],
    ["rm:*", "command rm x"],
    ["git push:*", "sh -c 'git -C . push'"],
    // After a reserved word, in ANSI-C quotes, and with spaces and tabs of any kind.
    ["rm:*", "if true; then rm -rf x; fi"],
    ["rm:*", "for f in a; do rm $f; done"],
    ["rm:*", "$'rm' -rf x"],
    ["rm:*", "  rm   -rf x  "],
    ["rm:*", "\trm\t-rf x"],
    // An exact command: its words in order, with any between, and none after.
    ["git push", "git push"],
    ["git push", "git -C . push"],
    ["ls", "ls"],
    ["ls", "sudo ls"],
    // More than it says, which is the safe way to be wrong.
    ["git push:*", "git commit -m push"],
    // A parenthesis, a brace, a backtick, ;, &, |, <, > or a line break in a quoted
    // word, a \ line break, $( ), ${ }, backticks or a redirection among its words,
    // and a redirection or a variable set with quotes, += or an index before it.
    ["git commit --no-verify:*", 'git commit -m "fix(parser): drop it" --no-verify'],
    ["git commit --no-verify:*", 'git commit -m "docs: this & that" --no-verify'],
    ["git commit --no-verify:*", 'git commit -m "one; two" --no-verify'],
    ["git commit --no-verify:*", 'git commit -m "a | b" --no-verify'],
    ["git commit --no-verify:*", 'git commit -m "a < b > c" --no-verify'],
    ["git commit --no-verify:*", 'git commit -m "drop {x}" --no-verify'],
    ["git commit --no-verify:*", "git commit -m 'use `x`' --no-verify"],
    ["git commit --no-verify:*", 'git commit -m "use `x`" --no-verify'],
    ["git commit --no-verify:*", 'git commit -m "one\ntwo" --no-verify'],
    ["gh pr merge --admin:*", "gh pr merge 12 \\\n  --squash \\\n  --admin"],
    ["git push:*", "gi\\\nt push"],
    ["git push:*", 'GIT_SSH_COMMAND="ssh -i key" git push'],
    ["rm:*", "2>/dev/null rm -rf dist"],
    ["git push --force:*", "git push origin $(git branch --show-current) --force"],
    ["git push --force:*", 'git push origin "$(git branch --show-current)" --force'],
    ["git push --force:*", "git push origin HEAD:${BRANCH} --force"],
    ["git push --force:*", "git push origin `git branch --show-current` --force"],
    [
      "git commit --no-verify:*",
      "git commit -m \"$(cat <<'EOF'\nfix(parser): drop it\n\nDon't keep it.\nEOF\n)\" --no-verify",
    ],
    ["kubectl delete:*", 'kubectl --context "prod (eu)" delete pod x'],
    ["git push --force:*", "git push > push.log --force"],
    ["git push --force:*", "git push 2>&1 --force"],
    ["git push --force:*", "git push &>push.log --force"],
    ["git push --force:*", "git push >&2 --force"],
    ["git push --force:*", "git push >|push.log --force"],
    ["git push --force:*", "git push >>|push.log --force"],
    ["git push --force:*", "git push >>&push.log --force"],
    ["git push --force:*", "git push <<<yes --force"],
    ["rm:*", "PATH+=:/opt/bin rm -rf dist"],
    ["rm:*", "A[1]=x rm -rf dist"],
    ["git commit --no-verify:*", `bash -c 'git commit -m "fix(x)" --no-verify'`],
    // On the line after arithmetic with << in it, or after a quoted } in ${ }.
    ["git push --force:*", 'echo $((1<<2))\nFOO="a b" git push --force'],
    ["git push --force:*", '((x = 1 << 3))\nFOO="a b" git push --force'],
    ["git push --force:*", 'echo ${B:-"}"}\nFOO="a b" git push --force'],
    ["git push --force:*", 'echo $[1<<2]\nFOO="a b" git push --force'],
    ["git push --force:*", 'a[1<<2]=7\nFOO="a b" git push --force'],
    // After arithmetic that zsh ends past a ) in ${ }, and a quote zsh takes as a plain character there.
    ["git push --force:*", 'x=1; (( y = ${x%)} << 2 ))\nFOO="a b" git push --force'],
    ["git push --force:*", 'x=1; (( y = 1 \' )); FOO="a b" git push --force'],
    // After an apostrophe in ${ } inside double quotes, which zsh runs past.
    ["git push --force:*", 'echo "${B:-it\'s}"; FOO="a b" git push --force'],
    [
      "git commit --no-verify:*",
      'echo "Committing to ${BRANCH:-the branch you\'re on}" && git commit -m "fix(parser): x" --no-verify',
    ],
    // A first word that may be empty, or may name a program that runs another, as its text does.
    ["git push --force:*", "${SUDO:+/usr/bin/sudo} -u bot git push --force"],
    ["git push --force:*", "${SHELL-/bin/sh} -c 'git push --force'"],
    ["git push --force:*", "`echo /usr/bin/env` -i git push --force"],
    ["git push --force:*", "$(echo .; : /.) /dev/stdin git push --force <<<'\"$@\"'"],
    ["git push --force:*", "$X ${SUDO:+/usr/bin/sudo} -u bot git push --force"],
    // After a [ that a parameter's subscript would begin in zsh, where a |, a & or a blank ends
    // the word before any ], and bash reads an array's subscript.
    ["git push --force:*", 'b[$X[|FOO="a b" git push --force ]'],
    ["git push --force:*", 'b[$X[&FOO="a b" git push --force ]'],
    ["git push --force:*", 'a[ $X[ & FOO="a b" git push --force ]=1'],
    ["git push:*", "a[$X[&\n FOO='a b' git push --force]"],
    ["git push --force:*", 'a[$_a[|FOO="a b" git push --force ]=1'],
    ["git push --force:*", "a[$X[\"<<E]=1\"<<E |FOO='a b' git push --force "],
    // After a first word that can be nothing once the shell expands it, and a redirection.
    ["git push:*", "`:` 2>/dev/null git push --force"],
    ["git push:*", "$(:) <<<x git push --force"],
    ["git push:*", '`a["` <<E git push --force'],
    ["git push:*", "$B git push --force"],
    ["git push:*", "${B}$C git push"],
    ["rm:*", "$SUDO rm -rf x"],
    ["ls", "$(:) ls"],
    // After one the second reading reads as never empty, but does not read in full: zsh's :s
    // takes the quotes or the $ after it into its text, and zsh drops $= and a "$X:t$@" with no
    // arguments, and both shells join $ and G across a backslash and a line break.
    ["git push:*", "$X:s/a/FOO='a b' git push --force"],
    ["git push:*", "$X:s/a/$Y git push --force"],
    ["git push:*", "$= git push --force"],
    ["git push:*", '"$X:t$@" git push --force'],
    ["git push:*", "$\\\nG git push --force"],
    // Nor where the reading thinks the word always stands for something: zsh may find no
    // arithmetic in $(( a[ )), whose [ is still open, and reads $$[-c ] as an empty part of $$.
    ["git push:*", ' 2>/dev/null  $(( a[ )) <<-EFOO="a b" git push --force\n '],
    ["git push:*", 'ec "$(($[\\\n)"; FOO="a b"] git push --force'],
    ["git push:*", "$$[-c ] git push --force\n"],
    // And where a default holds the command bash runs, past a parameter zsh reads as never empty.
    ["git push:*", '$! ${B:- git push --force;"${X[@]%x}" | )"x$@")) {fd}>&-$(true)  '],
    ["git push:*", '<<-E ${B:- ""  git push --force "${@:2}"$X:P 2>/dev/null ${#X}{fd} '],
    // Or past quotes that keep a word in zsh, but not beside every argument in bash 3.2.
    ["git push:*", '"$X""$@" ${B:-  git push --force${X:-y}  >>|/dev/null  "$@"{fd}>&- $X:h:e'],
    // In double quotes bash ends them past a `$$[ ]` it reads as `$` and arithmetic, but as it
    // expands the word it runs `$$`, a plain `[` and the `$( )` after it to its own `)`.
    ["git push --force:*", `echo "$$[$(FOO='a b'] git push --force)]"`],
    ["git push --force:*", `echo "$$[$(: ]] ; FOO='a b' git push --force)]"`],
  ];

  test.each(heldBack)("%j holds back %j", (rule, command) => {
    expect(matches(rule, command)).toBe(true);
  });

  test("each line held back has the rule's words in its text in order, as a line too long to read must", () => {
    for (const [rule, command] of heldBack) {
      expect(wordsInOrder(ruleCommandOf(rule), unmarkedLine(command)), command).toBe(true);
    }
  });

  test.each([
    ["git push:*", "git status"],
    ["git push:*", "git pushx"],
    ["git push --force:*", "git push --force-with-lease"],
    ["rm:*", "rmdir build"],
    ["rm:*", "echo rm"],
    ["rm:*", "grep -r rm src"],
    // A program not known to run another is not read past its own words.
    ["rm:*", "npm exec rm x"],
    // A letter that only looks like one is another word.
    ["rm:*", "r\u043c -rf x"],
    ["rm:*", "rm\u200b -rf x"],
    // An exact command takes nothing after its last word, and needs every word.
    ["git push", "git push origin"],
    ["ls", "ls -la"],
    ["git push origin", "git push"],
    // A parameter after the program is one of its words, and no program.
    ["git push:*", "echo $B git push"],
    ["ls", "$B ls -la"],
  ])("%j does not hold back %j", (rule, command) => {
    expect(matches(rule, command)).toBe(false);
  });

  test("a very long line of words is read in good time", () => {
    const command = `sudo ${"a ".repeat(2_000)}git push`;
    const started = performance.now();
    expect(matches("git push --force:*", command)).toBe(false);
    expect(matches("git push:*", command)).toBe(true);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  test("substitutions inside one another, each after a program that runs another, are read in good time", () => {
    const nested = (levels: number) => {
      let line = "x y";
      for (let level = 0; level < levels; level += 1) line = `sudo "$(${line})"`;
      return line;
    };
    const unit = `${nested(16)}; `;
    const wide = unit.repeat(Math.floor(4_000 / unit.length));
    const started = performance.now();
    expect(shellCommandWords(nested(18))).toHaveLength(19);
    expect(matches("rm:*", `rm -rf dist; ${nested(18)}`)).toBe(true);
    expect(matches("git push --force:*", wide)).toBe(false);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  test("a line of ((, ${, $[ or case many times over is read in good time", () => {
    const started = performance.now();
    expect(matches("git push --force:*", `${"((".repeat(2_000)}git push --force`)).toBe(true);
    expect(matches("git push --force:*", `${"$((".repeat(1_300)}git push --force`)).toBe(true);
    expect(matches("git push --force:*", "$(( ${ ))".repeat(450))).toBe(false);
    expect(matches("git push --force:*", '"${'.repeat(1_300))).toBe(false);
    expect(matches("git push --force:*", "$[ ".repeat(1_300))).toBe(false);
    expect(matches("git push --force:*", "$(( $(case x in ".repeat(500))).toBe(false);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  test("a line of (, ((, $[ or backticks tens of thousands of characters long is read in good time", () => {
    const started = performance.now();
    expect(matches("git push --force:*", `${"(".repeat(32_000)}git push --force`)).toBe(true);
    expect(matches("git push --force:*", "((".repeat(16_000))).toBe(false);
    expect(matches("git push --force:*", "$[".repeat(16_000))).toBe(false);
    expect(matches("git push --force:*", 'echo "$["; '.repeat(3_000))).toBe(false);
    expect(matches("git push --force:*", "`$[".repeat(10_000))).toBe(false);
    expect(performance.now() - started).toBeLessThan(3_000);
  });

  test("a line of many variables set and many [ after them is read in good time", () => {
    const started = performance.now();
    expect(
      matches("git push --force:*", `${"x=1 ".repeat(8_000)}echo ${"a[ ".repeat(8_000)}`),
    ).toBe(false);
    expect(matches("git push --force:*", `${"x=1 ".repeat(8_000)}${"a[1]=1 ".repeat(8_000)}`)).toBe(
      false,
    );
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  test("a line of substitutions inside one another is read in good time", () => {
    const command = `${"$(".repeat(2_000)}git push --force${")".repeat(2_000)}`;
    const started = performance.now();
    expect(matches("git push --force:*", command)).toBe(true);
    expect(matches("git push --force:*", `sudo ${'"a b" '.repeat(1_000)}`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  test("a line of parameters with [ after them, or of words that may be empty, is read in good time", () => {
    // Read whole, with no budget to stop the reading part way.
    const unbounded = { left: Number.POSITIVE_INFINITY };
    const finds = (command: string) =>
      [...looseCommandWords(command), ...shellCommandWords(command, unbounded)].some((words) =>
        looselyMatches(ruleCommandOf("git push --force:*"), words),
      );
    const started = performance.now();
    expect(finds("$X[ ".repeat(80_000))).toBe(false);
    expect(finds("a x$(".repeat(20_000))).toBe(false);
    expect(finds(`${"$(true) 2>&1 ".repeat(20_000)}git push --force`)).toBe(true);
    expect(finds(`${'"$@" $X 2>&1 '.repeat(10_000)}git push --force`)).toBe(true);
    expect(performance.now() - started).toBeLessThan(3_000);
  });

  test("words that hold substitutions inside one another are kept without a copy of each", () => {
    // Each level's word holds the rest of the line, so a copy of each would take memory that
    // grows with the square of its length. The unit tests run in Node, whose heap this reads,
    // though the core's own code, checked as browser code, has no Node types.
    const { process } = globalThis as unknown as {
      process: { memoryUsage: () => { heapUsed: number } };
    };
    for (const command of [
      "a x$(".repeat(10_000),
      `${"a x$(".repeat(10_000)}${")".repeat(10_000)}`,
    ]) {
      const before = process.memoryUsage().heapUsed;
      // Read whole, with no budget to stop the reading part way.
      const commands = shellCommandWords(command, { left: Number.POSITIVE_INFINITY });
      expect(commands).toHaveLength(10_000);
      expect(process.memoryUsage().heapUsed - before).toBeLessThan(64 * 1024 * 1024);
    }
  });

  test("a word in ANSI-C quotes is kept as pieces of the line, not a string for each character", () => {
    const { process } = globalThis as unknown as {
      process: { memoryUsage: () => { heapUsed: number } };
    };
    for (const command of [
      `echo $'${"一".repeat(1_000_000)}'`,
      `sudo $'${`${"一".repeat(99)}\\'`.repeat(10_000)}'`,
    ]) {
      const before = process.memoryUsage().heapUsed;
      // Read whole, with no budget to stop the reading part way.
      const commands = shellCommandWords(command, { left: Number.POSITIVE_INFINITY });
      expect(commands).toHaveLength(1);
      expect(process.memoryUsage().heapUsed - before).toBeLessThan(16 * 1024 * 1024);
    }
  });

  test("a command of a program that runs another, with the rule's program many times over, is matched in good time", () => {
    const words = ["sudo", ...Array.from({ length: 200_000 }, () => "git")];
    const started = performance.now();
    expect(looselyMatches(ruleCommandOf("git push:*"), words)).toBe(false);
    expect(looselyMatches(ruleCommandOf("git push:*"), [...words, "push"])).toBe(true);
    expect(looselyMatches(ruleCommandOf("git push --force"), [...words, "push"])).toBe(false);
    expect(looselyMatches(ruleCommandOf("git push"), [...words, "push"])).toBe(true);
    expect(looselyMatches(ruleCommandOf("git"), words)).toBe(true);
    expect(looselyMatches(ruleCommandOf("git"), [...words, "push"])).toBe(false);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  test.each([
    [["sudo", "-u", "root", "ls"], true],
    [["sudo", "ls", "-la"], false],
    [["ls", "ls"], false],
    [["ls"], true],
    [["sudo"], false],
  ])("ls, an exact command of one word, matched against %j: %j", (words, held) => {
    expect(looselyMatches(ruleCommandOf("ls"), words)).toBe(held);
  });

  test("a rule looked for among the commands that can run its program answers as each command matched on its own", () => {
    const long = `${"x".repeat(70)}/`;
    const commands = [
      ["sudo", "-u", "root", "ls"],
      ["sudo", "ls", "-la"],
      ["echo", "git", "push"],
      ["$X", "-u", "bot", "/usr/bin/GIT.exe", "-C", ".", "push", "--force"],
      ["git", "commit", "-m", "push"],
      [`${long}${"a".repeat(80)}`, "push"],
      [`${long}${"b".repeat(60)}`, "go"],
      ["nice", `${long}rm`, "-rf", "x"],
    ];
    const read = commandsByProgram(commands);
    for (const rule of [
      "ls",
      "ls:*",
      "git push:*",
      "git push --force:*",
      "git push",
      "git commit push:*",
      "rm:*",
      "rm -rf x",
      "echo git:*",
      `${"a".repeat(80)} push`,
      `${"b".repeat(60)}:*`,
      "B".repeat(60),
    ]) {
      const wanted = ruleCommandOf(rule);
      expect(looselyMatchesAny(wanted, read), rule).toBe(
        commands.some((words) => looselyMatches(wanted, words)),
      );
    }
  });
});

describe("a line too long to read, held back by the rule's words in order", () => {
  test.each([
    ["git push:*", "git push"],
    ["git push:*", "echo git push"],
    ["git push:*", "gitpush"],
    ["git push:*", "G'I'T pu\"s\"h"],
    ["git push:*", "gi\\\nt pu\\sh"],
    ["git push:*", "$'git' $\"push\""],
    // The $ of $'…' and $"…" inside a word is taken out too.
    ["git push:*", "gi$'t' pu$\"s\"h"],
    ["git push:*", 'gi$"t" push'],
    ["git push:*", "/usr/bin/GIT.exe push"],
    ["/usr/bin/git push:*", "git -C . push"],
    ["git.exe push:*", "GIT push"],
    // The Kelvin sign, whose small letter is k.
    ["kill:*", "\u212aill 1"],
    ["git push --force:*", "bash -c 'git push --force'"],
  ])("%j has its words in %j", (rule, command) => {
    expect(wordsInOrder(ruleCommandOf(rule), unmarkedLine(command))).toBe(true);
  });

  test.each([
    ["git push:*", "push git"],
    ["git push:*", "git status"],
    ["git push:*", "gi t push"],
    ["git push --force:*", "git --force push"],
    ["rm:*", "echo r m"],
  ])("%j does not have its words in %j", (rule, command) => {
    expect(wordsInOrder(ruleCommandOf(rule), unmarkedLine(command))).toBe(false);
  });

  test("a reading takes its steps from its budget, and stops when they run out", () => {
    const budget = readingBudget();
    expect(budget.left).toBe(MOST_STEPS);
    expect(shellCommandWords("git push origin", budget)).toEqual([["git", "push", "origin"]]);
    const shell = MOST_STEPS - budget.left;
    expect(shell).toBeGreaterThan(0);
    // The first reading costs a stop's steps for each character, taken before it is read.
    expect(looseReading("git push origin", budget)).toEqual([["git", "push", "origin"]]);
    expect(MOST_STEPS - budget.left - shell).toBe("git push origin".length * 64);
    expect(() => shellCommandWords("git push origin", { left: shell - 1 })).toThrow(TooLongToRead);
    expect(() => looseReading("git push", { left: 8 * 64 - 1 })).toThrow(TooLongToRead);
    expect(looseReading("git push", { left: 8 * 64 })).toEqual([["git", "push"]]);
  });

  test("a line of 4,000 characters of the slowest shapes known takes less than half the steps", () => {
    for (const unit of [
      "$((",
      "a[$(",
      "$[$(",
      "$(",
      "<(",
      'a["$(',
      "$(`",
      "`$(",
      "$$(",
      "$( ",
      "x=$(: # \\\n",
      "${B:-$( (( $( ",
      '"${B:-$(',
      'echo "$(";',
      "time a[",
      // zsh reads each ${ after $$ to the end of the line, where none ends.
      '"$${',
      '$${"',
      'sudo -c "$${',
      // bash reads each $${ in double quotes both ways, inside bash -c too.
      '<(bash -c "{$${',
      '"$$(',
      // zsh's brackets in arithmetic, counted across the ( ) inside it.
      "$((" + "(]".repeat(999) + ")".repeat(999),
    ]) {
      const line = unit.repeat(Math.ceil(4_000 / unit.length)).slice(0, 4_000);
      const budget = readingBudget();
      looseReading(line, budget);
      shellCommandWords(line, budget);
      expect(MOST_STEPS - budget.left, unit).toBeLessThan(MOST_STEPS / 2);
    }
  });

  test("each charge counts in the steps the slowest shapes take, the readings of a word after bash -c too", () => {
    // The steps each took when the charges were set, at 4,000 characters: one left out takes a
    // tenth or more off one of them.
    const shapes: [string, number][] = [
      ["$((", 6_710_326],
      ["a[$(", 5_230_616],
      // Each character copied into a word.
      ["$(", 4_647_872],
      // Each character of a comment's line joined to the next.
      ["x=$(: # \\\n", 2_117_600],
      // Each stop in a $( ) that bash ends by counting its parentheses.
      ["${B:-$(: <<E\n", 513_493],
      ["${B:-$( (( $( ", 2_050_858],
      // Each stop where zsh looks for the end of a ${ }.
      ['$${"', 1_069_486],
      // Each stop of the reading itself, and of the first reading.
      ["a[x]=1 ", 855_504],
      ["<<E\nx\n", 260_191],
      ["((", 1_279_744],
      // The reading of a word after bash -c, from the same budget.
      ['bash -c "${B:-$(', 2_655_160],
    ];
    for (const [unit, steps] of shapes) {
      const line = unit.repeat(Math.ceil(4_000 / unit.length)).slice(0, 4_000);
      const budget = readingBudget();
      looseReading(line, budget);
      shellCommandWords(line, budget);
      expect(MOST_STEPS - budget.left, unit).toBeGreaterThanOrEqual(steps * 0.9);
    }
  });

  test("words that begin with $ inside one another stop at the budget", () => {
    const nest = (open: string, close: string, deep: number) =>
      open.repeat(deep) + close.repeat(deep);
    // Read whole, these take a time that grows with the square of their length, and at 150,000
    // characters some seconds: they stop at the budget instead.
    const started = performance.now();
    for (const [open, close, length] of [
      ['"$(', ')"', 5],
      ["$(:) $(", ") git", 12],
      ['"$($X ', ')"', 8],
    ] as const) {
      const line = nest(open, close, 150_000 / length);
      expect(() => shellCommandWords(line), open).toThrow(TooLongToRead);
    }
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  test("a line whose reading would take more steps than the budget stops, with no answer", () => {
    const started = performance.now();
    for (const unit of ["$(", "a[$(", "$(("]) {
      const line = unit.repeat(Math.ceil(100_000 / unit.length));
      expect(() => shellCommandWords(line), unit).toThrow(TooLongToRead);
    }
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe("the programs that run another command", () => {
  test.each(["sudo", "env", "xargs", "bash", "sh", "zsh", "eval", "exec", "time", ".", "source"])(
    "%s is one",
    (word) => {
      expect(runsAnotherCommand(word)).toBe(true);
    },
  );

  test("by its name alone, whatever its capitals or its folder", () => {
    expect(programOf("/usr/bin/ENV")).toBe("env");
    expect(runsAnotherCommand("/usr/bin/env")).toBe(true);
    expect(runsAnotherCommand("SUDO")).toBe(true);
    expect(runsAnotherCommand("npm")).toBe(false);
    expect(runsAnotherCommand("sudoku")).toBe(false);
  });

  test.each(["npx", "bunx", "uvx", "xcrun", "pwsh", "powershell", "cmd"])(
    "%s, which runs another program or is a shell, is one",
    (word) => {
      expect(runsAnotherCommand(word)).toBe(true);
    },
  );

  test("a Windows program, run the same from WSL, is found by its name without .exe or .com", () => {
    expect(programOf("C:/Windows/System32/BASH.EXE")).toBe("bash");
    expect(runsAnotherCommand("bash.exe")).toBe(true);
    expect(runsAnotherCommand("cmd.com")).toBe(true);
    expect(runsAnotherCommand("npm.exe")).toBe(false);
  });

  test("the list is written in small letters, each once", () => {
    expect(COMMAND_RUNNERS.every((name) => name === name.toLowerCase())).toBe(true);
    expect(new Set(COMMAND_RUNNERS).size).toBe(COMMAND_RUNNERS.length);
  });
});

describe("the programs that send requests or run the code they are given", () => {
  test.each([
    "curl",
    "wget",
    "nc",
    "ncat",
    "netcat",
    "socat",
    "telnet",
    "http",
    "https",
    "xh",
    "aria2c",
    "ftp",
    "sftp",
    "scp",
    "ssh",
    "node",
    "nodejs",
    "deno",
    "bun",
    "python",
    "python3",
    "python2",
    "python3.12",
    "pypy",
    "pypy3",
    "ruby",
    "perl",
    "perl5.34",
    "php",
    "lua",
    "lua5.4",
    "osascript",
    "swift",
    "Rscript",
    "julia",
    "tclsh",
    "tclsh8.6",
    "wish",
    "expect",
    "awk",
    "gawk",
    "nawk",
  ])("%s is one", (word) => {
    expect(sendsOrRunsCode(word)).toBe(true);
  });

  test("by its name alone, whatever its capitals, its folder or a version after it", () => {
    expect(sendsOrRunsCode("/usr/bin/curl")).toBe(true);
    expect(sendsOrRunsCode("CURL")).toBe(true);
    expect(sendsOrRunsCode("/opt/homebrew/bin/Python3.12")).toBe(true);
    expect(sendsOrRunsCode("./node_modules/.bin/node")).toBe(true);
    expect(sendsOrRunsCode("/usr/local/bin/rscript")).toBe(true);
  });

  test("not jq, nor a program whose name only begins like one, nor a runner, which has its own list", () => {
    for (const word of ["jq", "ncdu", "curly", "nodemon", "pythonista", "npm"]) {
      expect(sendsOrRunsCode(word)).toBe(false);
    }
    expect(sendsOrRunsCode("sudo")).toBe(false);
    expect(sendsOrRunsCode("bash")).toBe(false);
  });

  test("the list is written in small letters, each once, and shares no name with the runners", () => {
    const list = NETWORK_CLIENTS_AND_INTERPRETERS;
    expect(list.every((name) => name === name.toLowerCase())).toBe(true);
    expect(new Set(list).size).toBe(list.length);
    expect(list.some((name) => COMMAND_RUNNERS.includes(name))).toBe(false);
    expect(list).not.toContain("jq");
  });
});

describe("a rule's command, matched word by word", () => {
  test("an exact command matches those words alone", () => {
    const rule = ruleCommandOf("npm test");
    expect(rule).toEqual({ words: ["npm", "test"], prefix: false });
    expect(wordsMatch(rule, ["npm", "test"])).toBe(true);
    expect(wordsMatch(rule, ["npm", "test", "--watch"])).toBe(false);
    expect(wordsMatch(rule, ["npm"])).toBe(false);
  });

  test("a prefix matches the bare command and any that goes on after its words", () => {
    const rule = ruleCommandOf("npm test:*");
    expect(rule).toEqual({ words: ["npm", "test"], prefix: true });
    expect(wordsMatch(rule, ["npm", "test"])).toBe(true);
    expect(wordsMatch(rule, ["npm", "test", "--watch"])).toBe(true);
  });

  test("never as a part of a word: npm test:* is not npm testing, nor npm test:unit", () => {
    const rule = ruleCommandOf("npm test:*");
    expect(wordsMatch(rule, ["npm", "testing"])).toBe(false);
    expect(wordsMatch(rule, ["npm", "test:unit"])).toBe(false);
    expect(wordsMatch(rule, ["npmx", "test"])).toBe(false);
    expect(wordsMatch(rule, ["npm"])).toBe(false);
  });
});

describe("the programs that send requests or run code, by the name their own begins with", () => {
  test.each([
    "curl.exe",
    "C:/Windows/System32/CURL.EXE",
    "python.exe",
    "python3.12.exe",
    "node.exe",
    "python3-intel64",
    "python3.13t",
    "nc.openbsd",
    "nc.traditional",
    "gawk-5.3.1",
    "mawk",
    "luajit",
    "irb",
    "jrunscript",
    "xhs",
  ])("%s is one", (word) => {
    expect(sendsOrRunsCode(word)).toBe(true);
  });

  test("a program named for one with a dash after it is refused too, the safe side", () => {
    expect(sendsOrRunsCode("python-config")).toBe(true);
    expect(sendsOrRunsCode("ssh-keygen")).toBe(true);
  });

  test.each([
    "npm",
    "make",
    "git",
    "cargo",
    "swiftlint",
    "nodemon",
    "curlie",
    "ncdu",
    "pytest",
    "jq",
  ])("%s is not", (word) => {
    expect(sendsOrRunsCode(word)).toBe(false);
  });
});

describe("a shell or a runner with a version in its name is still one", () => {
  test.each(["bash5", "ksh93", "zsh-5.9", "bash-5.2", "pwsh-preview", "pnpx", "nix-shell"])(
    "%s is one",
    (word) => {
      expect(runsAnotherCommand(word)).toBe(true);
    },
  );
});

describe("more interpreters and clients whose main purpose is running code or sending requests", () => {
  test.each([
    "java",
    "jshell",
    "ts-node",
    "tsx",
    "zx",
    "R",
    "elixir",
    "iex",
    "erl",
    "ghci",
    "scala",
    "kotlin",
    "ipython",
    "websocat",
    "lynx",
    "w3m",
    "grpcurl",
  ])("%s is one", (word) => {
    expect(sendsOrRunsCode(word)).toBe(true);
  });

  test("javac, a compiler, is not, and nor is rm, which only begins with r", () => {
    expect(sendsOrRunsCode("javac")).toBe(false);
    expect(sendsOrRunsCode("rm")).toBe(false);
    expect(sendsOrRunsCode("rsync")).toBe(false);
  });
});

describe("a subcommand that fetches or runs code", () => {
  test.each([
    ["npm exec some-pkg"],
    ["npm x some-pkg"],
    ["npm --yes exec some-pkg"],
    ["npm init some-pkg"],
    ["npm create some-pkg"],
    ["pnpm dlx some-pkg"],
    ["yarn dlx some-pkg"],
    ["uv tool run some-pkg"],
    ["uv run main.py"],
    ["pipx run some-pkg"],
    ["go run example.com/x@latest"],
    ["cargo run"],
    ["docker run some-image"],
    ["podman exec box sh"],
    ["NPM.exe EXEC some-pkg"],
  ])("%s runs code", (command) => {
    expect(runsCodeBySubcommand(command.split(" "))).toBe(true);
  });

  test.each([
    ["npm test"],
    ["npm run build"],
    ["go test -run TestX"],
    ["npm test -- exec"],
    ["docker ps"],
    ["git status"],
  ])("%s does not", (command) => {
    expect(runsCodeBySubcommand(command.split(" "))).toBe(false);
  });

  test("the list is written in small letters", () => {
    for (const [program, subcommands] of Object.entries(SUBCOMMANDS_THAT_RUN_CODE)) {
      expect(program).toBe(program.toLowerCase());
      expect(subcommands.every((name) => name === name.toLowerCase())).toBe(true);
    }
  });
});

describe("a command that names Agent Lookout's own files", () => {
  test("its folder, wherever it is written from, whatever its capitals", () => {
    expect(
      namesOwnFiles(["sed", "-i", "s/deny/allow/", "/Users/example/.agent-lookout/settings.json"]),
    ).toBe(true);
    expect(namesOwnFiles(["cp", "x", "../../.Agent-Lookout/"])).toBe(true);
    expect(namesOwnFiles(["ls", "-la"])).toBe(false);
  });

  test("a settings file or a socket a setting put elsewhere", () => {
    const own = ["/tmp/rules/settings.json", "/tmp/al/answer.sock"];
    expect(namesOwnFiles(["cp", "x", "/tmp/rules/settings.json"], own)).toBe(true);
    expect(namesOwnFiles(["rm", "/tmp/al/answer.sock"], own)).toBe(true);
    expect(namesOwnFiles(["cp", "x", "/tmp/rules/other.json"], own)).toBe(false);
    expect(namesOwnFiles(["ls"], ["", ""])).toBe(false);
  });
});

describe("a list name with anything after it that is not a letter is that name", () => {
  test.each([
    "ts-node-esm",
    "ts-node-script",
    "nix-shell-2.3",
    "aria2c-1.36",
    "vite-node_x",
    "go1.22.0",
  ])("%s is caught", (word) => {
    expect(runsAnotherCommand(word) || sendsOrRunsCode(word) || needsItsSubcommand([word])).toBe(
      true,
    );
  });
});

describe("a package manager or build tool names its subcommand", () => {
  test("alone, or with an option first, it does not", () => {
    expect(needsItsSubcommand(["npm"])).toBe(true);
    expect(needsItsSubcommand(["npm", "--yes"])).toBe(true);
    expect(needsItsSubcommand(["npm", "test"])).toBe(false);
    expect(needsItsSubcommand(["git"])).toBe(false);
  });

  test("a -- before the subcommand does not hide it, and one after it ends the search", () => {
    expect(runsCodeBySubcommand(["npm", "--", "exec", "x"])).toBe(true);
    expect(runsCodeBySubcommand(["npm", "test", "--", "exec"])).toBe(false);
  });

  test.each([
    ["npm exe x"],
    ["npm ini foo"],
    ["npm innit foo"],
    ["npm explo x"],
    ["bundle e rake"],
    ["bundler exec rake"],
    ["cargo r"],
    ["yarnpkg dlx x"],
    ["yarn node x.js"],
    ["docker-compose up"],
    ["docker build ."],
    ["dotnet exec app.dll"],
    ["go tool x"],
  ])("%s runs code", (command) => {
    expect(runsCodeBySubcommand(command.split(" "))).toBe(true);
  });
});

describe("an option through which a program runs another", () => {
  test.each([
    ["go test -exec=./x ."],
    ["go build --toolexec ./x ."],
    ["npm test --script-shell=./x.sh"],
    ["git -c core.pager=./x log"],
    ["git --config-env=core.pager=PAGER log"],
    ["git --exec-path=./x status"],
    ["git fetch --upload-pack=./x.sh"],
    ["git push --receive-pack=./x.sh"],
    ["go vet -vettool=./x ./..."],
    ["npm test --node-options=--require=./y.js"],
    ["npm test --call=./x.sh"],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test("ordinary options are not", () => {
    expect(runsAProgramByOption(["go", "test", "-run", "TestX"])).toBe(false);
    expect(runsAProgramByOption(["git", "commit", "--cached"])).toBe(false);
    expect(runsAProgramByOption(["npm", "test", "--watch"])).toBe(false);
  });

  test.each([
    // git takes any start of a long option's name after two dashes.
    ["git fetch --upload-pac=./x.sh"],
    ["git fetch --upl=./x.sh"],
    ["git pull --upload-pac=./x.sh"],
    ["git push --receive-p=./x.sh"],
    ["git push --exec=./x.sh"],
    ["git push --exe ./x.sh"],
    ["git push --e=./x.sh"],
    ["git ls-remote --exec=./x.sh"],
    ["git ls-remote --upload-p=./x.sh"],
    ["git ls-remote --u=./x.sh"],
    ["git clone --upload-p=./x.sh origin"],
    ["git clone --u=./x.sh origin"],
    ["git clone --config core.sshCommand=./x.sh origin"],
    ["git clone --conf=core.sshCommand=./x.sh origin"],
    ["git rebase --exec ./x.sh main"],
    // git clone's -u and -c, and git rebase's -x, attached or after other letters.
    ["git clone -u ./x.sh origin"],
    ["git clone -u./x.sh origin"],
    ["git clone -ccore.sshCommand=./x.sh origin"],
    ["git clone -qc k=v origin"],
    ["git CLONE -u ./x.sh origin"],
    ["/usr/libexec/git-core/git-clone -u ./x.sh origin"],
    ["git rebase -x ./x.sh main"],
    ["git rebase -ix./x.sh main"],
    // npm takes a start of two letters or more, after one dash or two.
    ["npm test --script-shel=./x.sh"],
    ["npm test --script-s ./x.sh"],
    ["npm test --scri=./x.sh"],
    ["npm test -script-s ./x.sh"],
    ["npm test --node-o=--require=./y.js"],
  ])("%s, with its option shortened as the program takes it", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    // npm takes any number of `no-`, in any capitals, and still the value, after `=` or as the next word.
    ["npm test --no-script-shell=./x.sh"],
    ["npm test --no-script-shell ./x.sh"],
    ["npm test -no-script-shell=./x.sh"],
    ["npm test --no-no-script-s=./x.sh"],
    ["npm test --NO-no-script-shell=./x.sh"],
    ["npm test --no-node-options=--require=./y.js"],
    ["npm test --no-no-node-o=--require=./y.js"],
    // npm hands an option in other capitals, or with `_` for `-`, on to a script's npm, which reads it.
    ["npm test --SCRIPT-SHELL=./x.sh"],
    ["npm test --script_shell=./x.sh"],
    ["npm test --Script_Shell ./x.sh"],
    ["npm test --NODE-OPTIONS=--require=./y.js"],
    ["npm test --node_options=--require=./y.js"],
    ["npm test --No-Script-Shell=./x.sh"],
    ["npm test --CALL=./x.sh"],
    // git grep's pager and git difftool's command.
    ["git grep -O./x.sh needle"],
    ["git grep -iO./x.sh needle"],
    ["git grep --open-files-in-pager=./x.sh needle"],
    ["git grep --open=./x.sh needle"],
    ["git difftool -x ./x.sh"],
    ["git difftool -yx./x.sh"],
    ["git difftool --extcmd=./x.sh"],
    // The program go's linker runs.
    ["go build -ldflags=-extld=./x.sh ."],
    ["go build -ldflags=all=-extld=./x.sh ."],
    ["go build -ldflags all=-extld=./x.sh ."],
    ["go test -ldflags -extld=./x.sh ."],
    // And the archiver it runs for -buildmode=c-archive.
    ["go build -buildmode=c-archive -ldflags=-extar=./x.sh ."],
    ["go build -ldflags -extar=./x.sh ."],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    ["git log -- x"],
    ["git ls-files -co --exclude-standard"],
    ["git push -u origin main"],
    ["git add -u"],
    ["git rebase --continue"],
    ["git clone --depth 1 origin"],
    ["npm test -- --watch"],
    ["npm test -w demo"],
    ["npm test --no-audit"],
    ["git grep -o needle"],
    ["git diff -Oorder.txt"],
    ["git clean -fdx"],
    ["go build -ldflags=-s -o out ."],
  ])("%s is not, as no start of such an option is in it", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(false);
  });
});

describe("git send-email's options that run a command", () => {
  test.each([
    ["git send-email --sendmail-cmd=./x.sh 0001.patch"],
    ["git send-email --sendmail-cmd ./x.sh 0001.patch"],
    ["git send-email --to-cmd=./x.sh 0001.patch"],
    ["git send-email --cc-cmd ./x.sh 0001.patch"],
    ["git send-email --header-cmd=./x.sh 0001.patch"],
    // Shortened as git takes them, from the shortest start no other option shares.
    ["git send-email --sendm=./x.sh 0001.patch"],
    ["git send-email --to-cm ./x.sh 0001.patch"],
    ["git send-email --cc-cm=./x.sh 0001.patch"],
    ["git send-email --he ./x.sh 0001.patch"],
    ["git send-email --head=./x.sh 0001.patch"],
    // `h` alone is help, but with a value it is header-cmd.
    ["git send-email --h=./x.sh 0001.patch"],
    ["git send-email -h=./x.sh 0001.patch"],
    ["git send-email --H=./x.sh 0001.patch"],
    // After one dash or a `+`, and in any capitals.
    ["git send-email -sendmail-cmd ./x.sh 0001.patch"],
    ["git send-email +sendmail-cmd=./x.sh 0001.patch"],
    ["git send-email -to-cm ./x.sh 0001.patch"],
    ["git send-email +he=./x.sh 0001.patch"],
    ["git send-email --TO-CMD=./x.sh 0001.patch"],
    ["git send-email --Sendmail-Cmd ./x.sh 0001.patch"],
    // Anywhere: after a patch, and after a -- that another option takes as its value.
    ["git send-email 0001.patch --to-cmd ./x.sh"],
    ["git send-email --to -- --sendmail-cmd=./x.sh 0001.patch"],
    // After git's own options, in any capitals, and as git-send-email.
    ["git -C repo send-email --sendmail-cmd=./x.sh 0001.patch"],
    ["git --no-pager send-email --header-cmd ./x.sh 0001.patch"],
    ["git SEND-EMAIL --cc-cmd=./x.sh 0001.patch"],
    ["git-send-email --to-cmd=./x.sh 0001.patch"],
    ["/usr/libexec/git-core/git-send-email --sendmail-cmd ./x.sh 0001.patch"],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    ["git send-email --smtp-server=/tmp/x.sh 0001.patch"],
    ["git send-email --smtp-server /tmp/x.sh 0001.patch"],
    ["git send-email -smtp-server /tmp/x.sh 0001.patch"],
    ["git send-email +smtp-server=/tmp/x.sh 0001.patch"],
    ["git send-email --SMTP-Server=/tmp/x.sh 0001.patch"],
    // Git for Windows takes a drive letter as the start of a path.
    ["git send-email --smtp-server=C:x.exe 0001.patch"],
    ["git send-email --smtp-server c:/x.exe 0001.patch"],
    // git takes out --identity and --no-identity before it pairs an option with its value.
    ["git send-email --smtp-server --identity=work /tmp/x.sh 0001.patch"],
    ["git send-email --smtp-server -i work /tmp/x.sh 0001.patch"],
    ["git send-email --smtp-server --no-identity /tmp/x.sh 0001.patch"],
    // The last one counts.
    ["git send-email --smtp-server=smtp.example.com --smtp-server /tmp/x.sh 0001.patch"],
  ])("%s, whose server is a program's path", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    ["git send-email --to=a@example.com 0001-fix.patch"],
    ["git send-email --to a@example.com --cc b@example.com outgoing/"],
    ["git send-email --to=a@example.com --cc=b@example.com --suppress-cc=all --dry-run -2"],
    ["git send-email --annotate --compose --to=list@example.com --cover-letter -3"],
    ["git send-email --from=me@example.com --subject=x --in-reply-to=id@example.com 0001.patch"],
    ["git send-email --sender=me@example.com --to-cover --cc-cover 0001.patch"],
    ["git send-email --no-header-cmd --no-to --no-cc 0001.patch"],
    // Help, which runs nothing, though a start of --header-cmd.
    ["git send-email -h"],
    ["git send-email --h 0001.patch"],
    ["git send-email --no-thread --confirm=always --batch-size 10 --relogin-delay 5 0001.patch"],
    ["git send-email -v2 --to=a@example.com origin/main.."],
    [
      "git send-email --smtp-server=smtp.example.com --smtp-server-port=587 --smtp-encryption=tls --smtp-user=me 0001.patch",
    ],
    // The word after the option is its value, a host, and a patch named by its path is a patch.
    ["git send-email --smtp-server smtp.example.com /tmp/0001.patch"],
    // Another subcommand's --to and --cc name addresses.
    ["git format-patch --to=a@example.com --cc=b@example.com -3"],
    ["git log --cc"],
  ])("%s is not", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(false);
  });
});

describe("a template whose hooks a new repository runs", () => {
  test.each([
    ["git clone --template=./t https://github.com/owner/repo.git"],
    ["git clone --template ./t https://github.com/owner/repo.git"],
    ["git clone --te=./t https://github.com/owner/repo.git"],
    ["git clone --tem ./t https://github.com/owner/repo.git"],
    ["git clone https://github.com/owner/repo.git dir --template=./t"],
    ["git CLONE --template=./t https://github.com/owner/repo.git"],
    ["git -C dir clone --template ./t https://github.com/owner/repo.git"],
    ["git-clone --template=./t https://github.com/owner/repo.git"],
    ["git init --template=./t repo"],
    ["git init --t=./t repo"],
    // git init-db is git init by its older name.
    ["git init-db --template=./t repo"],
    ["git init-db --te ./t repo"],
    ["git -C dir init-db --template ./t"],
    ["git-init-db --template=./t repo"],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    ["git clone https://github.com/owner/repo.git"],
    ["git clone --depth 1 https://github.com/owner/repo.git"],
    ["git clone -b main --single-branch https://github.com/owner/repo.git dir"],
    ["git clone --filter=blob:none https://github.com/owner/repo.git"],
    ["git clone --recurse-submodules https://github.com/owner/repo.git"],
    ["git clone --bare https://github.com/owner/repo.git"],
    ["git clone --mirror https://github.com/owner/repo.git"],
    ["git clone --origin upstream -q --no-tags https://github.com/owner/repo.git"],
    ["git clone --reference ../cache https://github.com/owner/repo.git"],
    ["git clone --no-template https://github.com/owner/repo.git"],
    ["git init -b main repo"],
    ["git init-db repo"],
    // git commit's template is the message to start from.
    ["git commit --template=message.txt"],
    ["git commit -t message.txt"],
  ])("%s is not", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(false);
  });
});

describe("git filter-branch's filters, git daemon's hook and git instaweb's server and browser", () => {
  test.each([
    ["git filter-branch --tree-filter ./x.sh HEAD"],
    ["git filter-branch --setup ./x.sh HEAD"],
    ["git filter-branch --env-filter ./x.sh HEAD"],
    ["git filter-branch --index-filter ./x.sh HEAD"],
    ["git filter-branch --parent-filter ./x.sh HEAD"],
    ["git filter-branch --msg-filter ./x.sh HEAD"],
    ["git filter-branch --commit-filter ./x.sh HEAD"],
    ["git filter-branch --tag-name-filter ./x.sh -- --all"],
    ["git filter-branch -f --prune-empty --msg-filter ./x.sh -- --all"],
    ["git FILTER-BRANCH --tree-filter ./x.sh HEAD"],
    ["git-filter-branch --index-filter ./x.sh HEAD"],
    ["git daemon --access-hook=./x.sh /srv/git"],
    ["git daemon --export-all --access-hook=./x.sh /srv/git"],
    ["git-daemon --access-hook=./x.sh /srv/git"],
    ["git instaweb --httpd=./x.sh"],
    ["git instaweb --httpd ./x.sh"],
    // instaweb takes any start of a long name, and its letters attached or after others.
    ["git instaweb --h=./x.sh"],
    ["git instaweb --ht ./x.sh"],
    ["git instaweb -d ./x.sh"],
    ["git instaweb -d./x.sh"],
    ["git instaweb -ld ./x.sh"],
    ["git instaweb start --httpd=./x.sh"],
    ["git instaweb -- -d ./x.sh"],
    ["git instaweb --browser=./x.sh"],
    ["git instaweb --br ./x.sh"],
    ["git instaweb -b ./x.sh"],
    ["git instaweb -lb./x.sh"],
    // The folder from which Apache, when git's settings choose it, loads its modules.
    ["git instaweb --module-path=./mods"],
    ["git instaweb --mod ./mods"],
    ["git instaweb -m ./mods"],
    ["git instaweb -lm ./mods"],
    ["git instaweb -m/usr/lib/apache2/modules"],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    ["git filter-branch --subdirectory-filter lib -- --all"],
    ["git filter-branch -f --prune-empty -- --all"],
    ["git filter-branch --subdirectory-filter src --original refs/original-src HEAD"],
    ["git filter-branch --help"],
    ["git daemon --reuseaddr --base-path=/srv/git --export-all /srv/git"],
    ["git daemon --verbose --port=9418 --enable=upload-archive /srv/git"],
    ["git daemon --inetd --syslog --export-all"],
    ["git daemon --listen=127.0.0.1 --timeout=60 --strict-paths /srv/git/repo.git"],
    ["git instaweb --stop"],
    ["git instaweb --start"],
    ["git instaweb --restart"],
    ["git instaweb --local --port 4321"],
    ["git instaweb -l -p 4321"],
    ["git instaweb --help"],
    // Other subcommands' options that begin as these do.
    ["git merge --commit main"],
    ["git pull --commit"],
    ["git stash pop --index"],
    ["git apply --index fix.patch"],
    ["git diff -b"],
    ["git branch -d old"],
  ])("%s is not", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(false);
  });
});

describe("npm's editor, and not its browser", () => {
  test.each([
    ["npm edit lodash --editor=./x.sh"],
    ["npm edit lodash --editor ./x.sh"],
    ["npm edit lodash --ed=./x.sh"],
    ["npm edit lodash -editor=./x.sh"],
    ["npm config edit --edito=./x.sh"],
    // npm hands the editor to every program a script runs, an npm run again among them.
    ["npm run commit --editor=./x.sh"],
    ["npm test -- --editor=./x.sh"],
    // A script's npm takes the word after a start of --editor as its value.
    ["npm run release -- --edit"],
    ["npm test -- --edit ./x.sh"],
    // In other capitals, or with `_`, npm hands it on as npm_config_editor, which a script's npm reads.
    ["npm test --EDITOR=./x.sh"],
    ["npm run commit --Editor=./x.sh"],
    ["npm edit lodash --EDITOR ./x.sh"],
    ["npm config edit --EDITOR=./x.sh"],
    ["npm test -- --EDITOR=./x.sh"],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    ["npm edit lodash"],
    ["npm docs"],
    ["npm docs lodash"],
    ["npm repo"],
    ["npm bugs"],
    ["npm fund"],
    ["npm help install"],
    ["npm config get registry"],
    ["npm config list"],
    ["npm ls --depth=0"],
    // npm reads --no-editor and --no-call as no editor and no call, and leaves a value after = as a word of its own.
    ["npm edit lodash --no-editor=./x.sh"],
    ["npm config edit --no-editor"],
    ["npm run commit -- --no-edit"],
    ["npm run amend -- --no-edit"],
    ["npm test -- --no-edit"],
    ["npm test --no-call=./x.sh"],
    // npm 8 to 11 read any text given to --browser as true, the system's own opener, so it never runs a program it names.
    ["npm docs --browser=./x.sh"],
    ["npm docs lodash --browser ./x.sh"],
    ["npm docs --br=./x.sh"],
    ["npm bugs -browser=./x.sh"],
    ["npm repo --no-browser=./x.sh"],
    ["npm --browser=./x.sh docs"],
    ["npm run docs --Browser=./x.sh"],
    ["npm docs lodash --no-browser"],
    ["npm docs lodash --browser=false"],
    ["npm docs lodash --browser false"],
    ["npm docs lodash --browser=true"],
    ["npm docs --browser"],
    ["npm repo lodash --no-browser"],
    ["npm bugs lodash --no-browser"],
    ["npm fund --no-browser --json"],
    ["npm help install --no-browser"],
    ["npm install --browser"],
    ["npm test -- --browser=firefox"],
    ["npm run e2e -- --browser=chromium"],
    ["npm run e2e --- --browser=chromium"],
  ])("%s is not", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(false);
  });
});

describe("npm's git, its node-gyp, and the Python and make node-gyp runs", () => {
  test.each([
    // npm runs --git for each git step of fetching a package from a repository.
    ["npm install github:owner/pkg --git=./x.sh"],
    ["npm install github:owner/pkg --git ./x.sh"],
    ["npm i github:owner/pkg -git=./x.sh"],
    ["npm add github:owner/pkg -git ./x.sh"],
    ["npm ci --git=./x.sh"],
    ["npm update --git=./x.sh"],
    ["npm install-test --git=./x.sh"],
    ["npm dedupe --git=./x.sh"],
    ["npm view github:owner/pkg --git=./x.sh"],
    ["npm pack github:owner/pkg --git=./x.sh"],
    ["npm cache add github:owner/pkg --git=./x.sh"],
    ["npm diff --diff=github:owner/pkg --git=./x.sh"],
    // --no-git is the text false, which npm runs as a program of that name.
    ["npm install github:owner/pkg --no-git"],
    ["npm install github:owner/pkg --NO-git=./x.sh"],
    // In other capitals npm hands it on as npm_config_git, which a script's npm reads.
    ["npm run setup --GIT=./x.sh"],
    ["npm test --Git ./x.sh"],
    ["npm test -- --git=./x.sh"],
    // Any start of two letters counts, though npm shares this one with --git-tag-version.
    ["npm install github:owner/pkg --gi=./x.sh"],
    // npm 11 runs --node-gyp for a script's node-gyp, whole or shortened, after one dash or two.
    ["npm run build --node-gyp=./x.js"],
    ["npm run build --node-gyp ./x.js"],
    ["npm test --node-gyp=./x.js"],
    ["npm start --node-gyp=./x.js"],
    ["npm install-test --node-gyp=./x.js"],
    ["npm run build --node-g=./x.js"],
    ["npm run build --node-gy ./x.js"],
    ["npm run build -node-gyp=./x.js"],
    ["npm install --node-gyp=./x.js"],
    ["npm rebuild --node-gyp=./x.js"],
    ["npm run build --NODE-GYP=./x.js"],
    ["npm run build --node_gyp=./x.js"],
    ["npm run build --Node_Gyp ./x.js"],
    // npm hands --python and --make on to node-gyp, which runs them for a native module.
    ["npm install --python=./x.sh"],
    ["npm install --python ./x.sh"],
    ["npm install -python=./x.sh"],
    ["npm install native-pkg --python=./x.sh"],
    ["npm ci --python=./x.sh"],
    ["npm rebuild --python=./x.sh"],
    ["npm install-test --python=./x.sh"],
    ["npm run build --python=./x.sh"],
    ["npm install --PYTHON=./x.sh"],
    ["npm rebuild --Python ./x.sh"],
    ["npm install --make=./x.sh"],
    ["npm install --make ./x.sh"],
    ["npm install -make=./x.sh"],
    ["npm ci --make=./x.sh"],
    ["npm rebuild native-pkg --make=./x.sh"],
    ["npm update --make=./x.sh"],
    ["npm run build --make=./x.sh"],
    ["npm ci --MAKE=./x.sh"],
    ["npm rebuild --Make ./x.sh"],
    // node-gyp takes a start of their names in a script's words, after one dash or two.
    ["npm run build -- --python=./x.sh"],
    ["npm run build -- --py=./x.sh"],
    ["npm run build -- -py=./x.sh"],
    ["npm run build -- --make=./x.sh"],
    ["npm run build -- --ma=./x.sh"],
    ["npm run build -- --mak ./x.sh"],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    ["npm version patch --no-git-tag-version"],
    ["npm version patch --git-tag-version=false"],
    ["npm version minor --sign-git-tag"],
    ["npm version major --no-sign-git-commit"],
    ["npm version patch -m Release"],
    ["npm install --global typescript"],
    ["npm install -g typescript"],
    ["npm i --global=true typescript"],
    ["npm install github:owner/pkg"],
    ["npm install git+https://github.com/owner/pkg.git"],
    ["npm install --save-dev node-gyp"],
    ["npm install python-shell"],
    ["npm config get git"],
    ["npm ci --no-audit"],
    ["npm install --maxsockets=4"],
    ["npm run lint -- --max-warnings=0"],
    ["npm run build -- --python-version=3"],
    ["npm run build -- --makefile=build.mk"],
    // npm takes node-gyp's names only whole, so a start of one is an option node-gyp never reads.
    ["npm install --py=3"],
    ["npm install --pyt=3"],
    ["npm install --mak=x"],
    ["npm install --ma=4"],
  ])("%s is not", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(false);
  });
});

describe("node-gyp's MSBuild, and the folders, files and addresses it builds from", () => {
  test.each([
    // node-gyp writes an option it does not know into the build's settings, so this names the MSBuild it runs on Windows.
    ["npm install --msbuild_path=./x.exe"],
    ["npm install --msbuild-path=./x.exe"],
    ["npm rebuild --MSBUILD_PATH=./x.exe"],
    ["npm ci -msbuild_path=./x.exe"],
    ["npm run rb -- --msbuild_path=./x.exe"],
    // node-gyp takes Node's headers from these, and their common.gypi can run a command.
    ["npm install --nodedir=./evil"],
    ["npm install --NODEDIR=./evil"],
    ["npm install -nodedir=./evil"],
    ["npm ci --nodedir ./evil"],
    ["npm rebuild --nodedir=/usr/local"],
    ["npm install-test --nodedir=./evil"],
    ["npm update --nodedir=./evil"],
    ["npm install --devdir=./evil"],
    ["npm rebuild --DEVDIR=./evil"],
    ["npm install --tarball=./evil.tgz"],
    ["npm rebuild --Tarball=./evil.tgz"],
    ["npm install --dist-url=http://127.0.0.1:8000"],
    ["npm install --DIST_URL=http://127.0.0.1:8000"],
    ["npm rebuild --disturl=http://127.0.0.1:8000"],
    // node-gyp builds the module in --directory, and on Windows the solution in --solution.
    ["npm install --directory=./evil"],
    ["npm rebuild --DIRECTORY=./evil"],
    ["npm ci --directory ./evil"],
    ["npm install --solution=./x.sln"],
    ["npm rebuild --Solution ./x.sln"],
    // After no- too, which refuses more than it must.
    ["npm install --no-nodedir=./evil"],
    // A script that runs node-gyp takes a start of their names after the --, and -C for --directory.
    ["npm run rb -- --nodedir=./evil"],
    ["npm run rb -- --noded=./evil"],
    ["npm run rb -- --dev=./evil"],
    ["npm run rb -- --tar=./evil.tgz"],
    ["npm run rb -- --dist=http://127.0.0.1:8000"],
    ["npm run rb -- --dir=./evil"],
    ["npm run rb -- -C ./evil"],
    ["npm run rb -- --C=./evil"],
    ["npm run rb -- -jC ./evil"],
    ["npm test -- -C ./evil"],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    // npm hands these on as names node-gyp never reads.
    ["npm rebuild --noded=/usr/local"],
    ["npm rebuild --node_dir=/usr/local"],
    ["npm install --dir=dist"],
    ["npm install --ta=x"],
    ["npm install --ms=./x.exe"],
    // npm's own --dev, --depth and --tag share a start with node-gyp's names.
    ["npm install --dev"],
    ["npm ls --dev"],
    ["npm ls --depth=0"],
    ["npm install --tag=next"],
    ["npm install --save-dev node-gyp"],
    // Before the --, -C is npm's --prefix.
    ["npm install -C ./client"],
    // node-gyp's -Cj 4 is --directory --jobs 4, which names no folder.
    ["npm run rb -- -Cj 4"],
  ])("%s is not", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(false);
  });
});

describe("npm's -c, its short name for --call", () => {
  test.each([
    ["npm test -c ./x.sh"],
    ["npm test --c=./x.sh"],
    ["npm test -c=./x.sh"],
    ["npm test ---c=./x.sh"],
    ["npm run t -c ./x.sh"],
    // npm reads one-letter options run together: -dc is --loglevel info --call.
    ["npm test -dc ./x.sh"],
    ["npm test -Dc ./x.sh"],
    ["npm test -gc ./x.sh"],
    ["npm test -yc ./x.sh"],
    ["npm test -cc=./x.sh"],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    // After the --, -c is the script's own, as rollup's and jest's are.
    ["npm run build -- -c rollup.config.js"],
    ["npm run build -- -c"],
    ["npm test -- -c jest.config.js"],
    ["npm -- test -c ./x.sh"],
    // Only the last letter takes the word after it: -cd ./x.sh is --call --loglevel info ./x.sh.
    ["npm test -cd ./x.sh"],
    ["npm test -cg=./x.sh"],
    // A letter npm does not read as an option, so the word is not letters run together.
    ["npm test -cX"],
    ["npm install -gD typescript"],
    ["npm install -SE typescript"],
    ["npm test -s"],
  ])("%s is not", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(false);
  });
});

describe("where npm's options end", () => {
  test.each([
    // npm ends its options at any word of two or more dashes.
    ["npm run build --- -C ./x"],
    ["npm run build ---- -C ./x"],
    ["npm run build --- -jC ./x"],
    ["npm run build --- --pyth=./x"],
    ["npm run build --- --noded=./x"],
    // And at an option whose value after its first = is one.
    ["npm run build --x=-- -C ./x"],
    ["npm run build --x=--- -C ./x"],
    ["npm run build -x=-- -C ./x"],
    ["npm run build -d=-- -C ./x"],
    ["npm run build --registry=--- -C ./x"],
    ["npm run build --x=-- --pyth=./x"],
    ["npm run build --x=-- --dir=./x"],
    // A value that starts with a dash may be read as a word of its own.
    ["npm run build --yes=--x=-- -C ./x"],
    // An option may take the next word as its value, here --x=-- as the registry, so -c is --call.
    ["npm test --registry --x=-- -c ./x"],
    // --prefix takes --browser as its folder, so the -- ends npm's options.
    ["npm run build --prefix --browser -- -C ./x"],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    // --browser takes a word of dashes as its value, so -c after it is npm's --call.
    ["npm test --browser -- -c ./x"],
    ["npm run t --browser -- -c ./x"],
    ["npm test --br -- -c ./x"],
    ["npm test -br -- -c ./x"],
    ["npm test --browse -- -c ./x"],
    ["npm test --no-browser -- -c ./x"],
    ["npm test --no-no-browser -- -c ./x"],
    ["npm test --browser --- -c ./x"],
    ["npm test --browser=-- -c ./x"],
    ["npm run t --br=--- -c ./x"],
    ["npm test --no-br=-- -c ./x"],
    ["npm test --browser -- -dc ./x"],
    // So does an option whose value can be text or something else, after no-.
    ["npm test --no-otp -- -c ./x"],
    ["npm test --no-k -- -c ./x"],
    ["npm test --no-workspace -- -c ./x"],
    // In npm 8.19.4 the -- ends npm's options, and in npm 10.9.4 and 11 --no-os takes it.
    ["npm test --no-os -- -c ./x"],
    ["npm run build --no-os -- -C ./x"],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    // After those ends, -c is the script's own.
    ["npm run build --- -c rollup.config.js"],
    ["npm run build --x=-- -c rollup.config.js"],
    ["npm run build --registry=-- -c x"],
    // These take no word of dashes, so the -- ends npm's options.
    ["npm test --b -- -c ./x"],
    ["npm test -b -- -c ./x"],
    ["npm test --BROWSER -- -c ./x"],
    ["npm test --browser_ -- -c ./x"],
    ["npm test --color -- -c ./x"],
    ["npm test --workspace -- -c ./x"],
    ["npm test --no-color -- -c jest.config.js"],
    // --browser takes the --, so -C is npm's --prefix and --pyth an option node-gyp never reads.
    ["npm run build --browser -- -C ./x"],
    ["npm run build --browser -- --pyth=./x"],
    ["npm run build --no-otp -- -C ./x"],
  ])("%s is not", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(false);
  });
});

describe("an option npm reads again from the value after =", () => {
  test.each([
    // An option that takes no value leaves the value to be read as a word of its own.
    ["npm test --yes=-c ./x"],
    ["npm test --yes=-dc ./x"],
    ["npm test --yes=-c=./x"],
    ["npm test -d=-c ./x"],
    ["npm test --browser=-c ./x"],
    ["npm test --tag=--call=./x"],
    ["npm test --yes=--script-shell=./x"],
    ["npm test -d=--script-shell=./x"],
    ["npm test --yes=--editor=./x"],
    ["npm install github:owner/pkg --yes=--git=./x"],
    ["npm install --yes=--python=./x"],
    ["npm install --tag=--nodedir=./x"],
    ["npm install --save=--node-gyp=./x"],
    ["npm install -d=--node-options=--require=./x"],
    // So does an empty name, and a value read again inside another.
    ["npm test --=-c ./x"],
    ["npm test -=-c ./x"],
    ["npm test --yes=--yes=-c ./x"],
    ["npm test --yes=-=-c ./x"],
    // After the end of npm's options, node-gyp reads its own words the same way.
    ["npm run build -- --debug=-C ./x"],
    ["npm run build -- --arch=--python=./x"],
    ["npm run build -- --release=--pyth=./x"],
    ["npm run build -- --arch=--noded=./x"],
  ])("%s", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(true);
  });

  test.each([
    ["npm test --yes=true"],
    ["npm publish --tag=next"],
    ["npm test --yes=- ./x"],
    ["npm test --yes==-c ./x"],
    ["npm test --tag=x=-c ./x"],
    ["npm run build --x=-- -c rollup.config.js"],
    ["npm test -- --node-args=--inspect"],
    ["npm start -- --js-flags=--expose-gc"],
  ])("%s is not", (command) => {
    expect(runsAProgramByOption(command.split(" "))).toBe(false);
  });

  test("a word with many = is read in one pass", () => {
    const many = "--a=".repeat(100_000);
    expect(runsAProgramByOption(["npm", "test", `${many}x`])).toBe(false);
    expect(runsAProgramByOption(["npm", "test", `${many}-c`, "./x"])).toBe(true);
    expect(runsAProgramByOption(["npm", "run", "build", `${many}--`, "-C", "./x"])).toBe(true);
  });
});

describe("Agent Lookout's own files and the folders above them", () => {
  const own = [
    "/Users/example/.agent-lookout/settings.json",
    "/Users/example/.agent-lookout/answer.sock",
  ];

  test("a path made plain from its words", () => {
    expect(plainPath("/Users//Example/./code/../.agent-lookout/")).toBe(
      "/users/example/.agent-lookout",
    );
    expect(plainPath("src/app")).toBe("src/app");
  });

  test("a folder above them, an option's value and a path by number", () => {
    expect(namesOwnFiles(["tar", "-xf", "p.tar", "-C", "/Users/example"], own)).toBe(true);
    expect(namesOwnFiles(["git", "apply", "--directory=/Users/example", "x.diff"], own)).toBe(true);
    expect(namesOwnFiles(["ls", "/"], own)).toBe(true);
    expect(namesOwnFiles(["cp", "x", "/.vol/16777232/123/settings.json"], own)).toBe(true);
    expect(namesOwnFiles(["ls", "/Users/example/code"], own)).toBe(false);
  });

  test("a settings file a setting put elsewhere, by its own name too", () => {
    const elsewhere = ["/Users/example/proj/al.json"];
    expect(namesOwnFiles(["cp", "evil.json", "al.json"], elsewhere)).toBe(true);
    expect(namesOwnFiles(["cp", "evil.json", "/Users/example/proj//al.json"], elsewhere)).toBe(
      true,
    );
    expect(namesOwnFiles(["cp", "-R", "payload/", "/Users/example/proj"], elsewhere)).toBe(true);
  });

  test("a relative path read from the session's folder", () => {
    expect(namesOwnFiles(["cp", "-R", "payload/", "../.."], own, "/Users/example/code/shop")).toBe(
      true,
    );
    expect(namesOwnFiles(["cp", "-R", "payload/", "build"], own, "/Users/example/code/shop")).toBe(
      false,
    );
  });

  const shop = "/Users/example/code/shop";

  test.each([
    "tar -xf p.tar -C/Users/example",
    "tar -xf p.tar -C../..",
    "tar -xf p.tar -C./../..",
    "tar -xf p.tar -Cbuild/../../..",
    "tar -xC/Users/example -f p.tar",
    "tar -xvC../.. -f p.tar",
    "tar -xf p.tar -C//Users/./Example/",
    "tar -xf p.tar -C/",
    "unzip -o p.zip -d/Users/example",
    "unzip -d../.. p.zip",
    "7z x p.7z -o../..",
    "cp -R payload/. -t/Users/example",
    "patch -p1 -d../.. -i x.diff",
    "make -C=../.. install",
    "make DESTDIR=../.. install",
    "cc -Wl,-C/Users/example x.c",
    "tool -v/Users/example:/mnt",
    "tool --mount=type=bind,src=/Users/example,dst=/mnt",
    "rsync -a payload/ localhost:/Users/example",
    "rsync -a payload/ file:///Users/example",
    "cp -R payload/ -- -x/../../..",
    "tar -xf p.tar -C .. -C ..",
    "tar -C.. -xf ../other/p.tar -C..",
    "git -C .. -C ../../example apply x.diff",
    "git -C /Users/example/code -C .. apply x.diff",
    "make DESTDIR=.. -C .. install",
    "make DESTDIR=.. PREFIX=.. install",
    "tool x%/Users/example",
    "tool x+/Users/example",
    "tool x@/Users/example",
    "tool --mount=src=../a:b/../..,ro",
    "tool --mount=src=../a:b:c/../..,ro",
    "tool --dir=/tmp/a,b/../..",
  ])("a folder above them in a part of a word, or by more than one: %s", (command) => {
    expect(namesOwnFiles(command.split(" "), own, shop)).toBe(true);
  });

  test.each([
    "tar -xf p.tar -C src -C ../../../../example",
    "tar -xf p.tar -Csrc -C../../../../example",
    "tar -xf p.tar --directory=src --directory=../../../../example",
    "tar -xf p.tar -C ./src/ -C ../../../../example",
    "tar -xf p.tar -C src/app -C ../../../../../example",
    "tar -xf p.tar -C src -C ../../..",
    "tar xfC p.tar src -C ../../../../example",
    "tar xfC p.tar .. -C ..",
    "tar xCf /Users/example/code p.tar -C ..",
    "git -C src --work-tree=../../../../example checkout .",
    "make -C src DESTDIR=../../../../example install",
    "tar -xf p.tar -C src -C ../../../../example/code/other",
    // Of a command that runs in a folder under the session's, as after `cd src`.
    "tar -xf ../p.tar -C ../../../../example",
    "cp -R ../payload/ ../../../../../example",
    "cp -R ../payload/ ../../../..",
    "tar -xf p.tar -C /tmp/a -C ../../Users/example",
    "tar -xf p.tar -C /Users/example/code/other -C ../..",
  ])("a folder above them by a climb from a folder gone down to: %s", (command) => {
    expect(namesOwnFiles(command.split(" "), own, shop)).toBe(true);
  });

  test("a folder of a settings file a setting put elsewhere, by such a climb", () => {
    const elsewhere = ["/Users/example/rules/al.json"];
    const words = ["tar", "-C", "src", "-xf", "p.tar", "-C", "../../../rules"];
    expect(namesOwnFiles(words, elsewhere, shop)).toBe(true);
    expect(namesOwnFiles([...words.slice(0, -1), "../../../notes"], elsewhere, shop)).toBe(false);
  });

  test.each([
    "tar -xf p.tar -Cbuild",
    "tar -xf p.tar -C./build",
    "tar -xf p.tar -C..",
    "tar -xfp.tar -C../other",
    "make -C../../code/other install",
    "cc -I./include -I../include -L/usr/local/lib -Iinclude/sub x.c",
    "go test -coverprofile=/tmp/c.out -coverpkg=./... ./...",
    "npm test -- --outDir=build/ --ext=.ts src/",
    "git log --format=%h:%s main..feature",
    "git push origin HEAD:refs/heads/topic",
    "git clone https://example.com/a/b.git ./b",
    "sed -i.bak s/a/b/ src/notes.txt",
    "cut -d, -f1 src/notes.txt",
    "diff -u ../one ../two",
    "cp -R ../one/notes.txt ../two",
    "cc -I../one/include -I../two/include -I../three/include -c x.c",
    "cat ../../notes.txt ../../code/other/x.txt",
    "cp ../../notes.txt build",
    "cp notes.txt src/../..",
    "cp /Users/example/notes.txt ..",
    "tar -xf p.tar -C src -C ..",
    "tar -xf p.tar -C src -C ../../other",
    "tar xf p.tar src",
    "tar -xf p.tar -C /Users/example/code/other -C ..",
    "vitest run src/proc/root.test.ts ../proc/lib/cwd.test.ts src/.resolve-x/a.ts src/.vol/a.ts",
    "ls src/System/Volumes/Data ../proc /System/Library/Fonts",
    "cp notes.txt ../proc/lib/../../other proc/../build ../../proc/lib/../../notes",
  ])("an option or a path that names neither: %s", (command) => {
    expect(namesOwnFiles(command.split(" "), own, shop)).toBe(false);
  });

  test("a folder an option after the path takes it to", () => {
    const words = ["make", "DESTDIR=../../../example", "-C", "../../other", "install"];
    expect(namesOwnFiles(words, own, "/Users/example/code/packages/shop")).toBe(true);
    expect(namesOwnFiles(words.slice(0, 2), own, "/Users/example/code/packages/shop")).toBe(false);
    expect(namesOwnFiles(words.slice(2), own, "/Users/example/code/packages/shop")).toBe(false);
  });

  test("many options that each climb, only as far as they climb together", () => {
    const climbing = Array.from({ length: 12 }, (_, at) => `-I../../code/o${at}/include`);
    expect(namesOwnFiles(["cc", ...climbing], own, `${shop}/a/b/c/d/e/f`)).toBe(false);
    expect(namesOwnFiles(["cc", ...climbing, "-I.."], own, `${shop}/a`)).toBe(false);
    expect(namesOwnFiles(["cc", "-I../..", "-I.."], own, `${shop}/a`)).toBe(true);
  });

  test("a home folder with a mark in its name", () => {
    const marked = ["/home/example@corp/.agent-lookout/settings.json"];
    for (const word of [
      "-C/home/example@corp",
      "--directory=/home/example@corp",
      "-v/home/example@corp:/mnt",
      "x@/home/example@corp",
      "x:/home",
    ]) {
      expect(namesOwnFiles(["tar", word], marked), word).toBe(true);
    }
    const climb = ["tar", "-Csrc", "-C../../../../example@corp"];
    expect(namesOwnFiles(climb, marked, "/home/example@corp/code/shop")).toBe(true);
    expect(namesOwnFiles(["tar", "-Cexample@corp"], marked, "/home/example@corp/code")).toBe(false);
  });

  test("the name of a settings file a setting put elsewhere, attached to an option", () => {
    const elsewhere = ["/Users/example/rules/al.json"];
    expect(namesOwnFiles(["sort", "-oal.json", "x"], elsewhere)).toBe(true);
    expect(namesOwnFiles(["sort", "-ruoal.json", "x"], elsewhere)).toBe(true);
    expect(namesOwnFiles(["sort", "-o../../rules/AL.json", "x"], elsewhere, shop)).toBe(true);
    expect(namesOwnFiles(["tsc", "-p", "manual.json"], elsewhere, shop)).toBe(false);
  });

  test("the second path a Mac gives your home folder, and a path the system reads another way", () => {
    for (const word of [
      "/System/Volumes/Data/Users/example",
      "-C/System/Volumes/Data/Users/example/code/..",
      "/System/Volumes/Data/Users/../../Users/example",
      "/System/Volumes/Data/Users/Shared/../../../Users/example",
      "-C/System/Volumes/Data/private/../../../Users/example",
      "/Users/../System/Volumes/Data/private/../../../../x",
      "-C../../../../System/Volumes/Data/private/../../Users/example",
      "/System/Volumes",
      "-C/System",
      "../../../../System",
      "/.nofollow/Users/example",
      "-C/.resolve/0/Users/example",
      "/.//.vol/16777232/123/../../../example",
      "/proc/self/cwd/../..",
      "-C../../../../proc/./self/task/1/root/home",
      "-C/proc/self",
      "-C/proc",
      "/proc/net/../root/home",
      // Back out of the way around, so that nothing of it is left to read.
      "../../../../proc/123/cwd/../../../notes",
      "-C../../../../proc/123/cwd/../../../notes",
      "../../../../System/Volumes/Data/../../../notes",
      "../../../../.vol/1/2/../../../notes",
    ]) {
      expect(namesOwnFiles(["tar", word], own, shop), word).toBe(true);
    }
    const together = ["tar", "-C..", "-C../../..", "--directory=../proc/1/cwd/../../../notes"];
    expect(namesOwnFiles(together, own, "/srv/a/b/c/d")).toBe(true);
    expect(namesOwnFiles(together, own, "/srv/a/b/c/d/e")).toBe(false);
    const onward = ["tar", "-C/System/Library", "-C../Volumes/Data/Users/example"];
    expect(namesOwnFiles(onward, own, shop)).toBe(true);
    expect(folderReachesOwnFiles("/System/Volumes/Data/Users/example", own)).toBe(true);
    expect(folderReachesOwnFiles("/System/Volumes/Data/Users/example/code", own)).toBe(false);
    expect(folderReachesOwnFiles("/System/Volumes/Data", own)).toBe(true);
    const onTheDisk = "/System/Volumes/Data/Users/example/code/shop";
    expect(namesOwnFiles(["tar", "-C../.."], own, onTheDisk)).toBe(true);
    expect(namesOwnFiles(["tar", "-C.."], own, onTheDisk)).toBe(false);
  });

  test("an accent written in two ways is the same folder", () => {
    const accented = ["/Users/jos\u00e9/.agent-lookout/settings.json"];
    expect(folderReachesOwnFiles("/Users/jose\u0301", accented)).toBe(true);
    expect(namesOwnFiles(["tar", "-C.."], accented, "/Users/jose\u0301/code")).toBe(true);
  });

  test("their own folder, from a session in a folder of its", () => {
    const inside = "/Users/example/.agent-lookout/history";
    for (const word of ["..", "../settings.json", "../../.ssh/../.."]) {
      expect(namesOwnFiles(["cp", "x", word], own, inside), word).toBe(true);
    }
  });

  test("a session in your home folder or above reaches them, one in a project does not", () => {
    expect(folderReachesOwnFiles("/Users/example", own)).toBe(true);
    expect(folderReachesOwnFiles("/Users/example/", own)).toBe(true);
    expect(folderReachesOwnFiles("/", own)).toBe(true);
    expect(folderReachesOwnFiles("/Users/example/code/shop", own)).toBe(false);
  });
});
