import {
  commandsByProgram,
  type CommandsByProgram,
  folderReachesOwnFiles,
  looselyMatchesAny,
  looseReading,
  namesOwnFiles,
  needsItsSubcommand,
  plainCommandWords,
  readingBudget,
  ruleCommandOf,
  runsAnotherCommand,
  runsAProgramByOption,
  runsCodeBySubcommand,
  sendsOrRunsCode,
  shellCommandWords,
  strippedUnmarkedLine,
  unmarkedLine,
  wordsInOrder,
  wordsMatch,
} from "./commandWords.ts";
import {
  COMMAND_TOOL,
  EVERY_TOOL,
  isServerName,
  MCP_SEPARATOR,
  type PermissionRule,
  type RuleDecision,
} from "./permissionRules.ts";

/**
 * Which rule, if any, decides a permission request. Pure.
 *
 * Deny goes first, then ask, then allow, as Claude Code's own permission
 * rules do: a deny rule that matches wins over any other, and an ask rule
 * over an allow rule, however much narrower the allow rule is. Of the rules
 * of one kind, the first in the list is the one named. No rule matching is no
 * decision, and the request waits for the person as it would with no rules.
 *
 * A deny or an ask rule only holds a request back, so it may match loosely:
 * a rule for a tool matches every request of that tool, a rule for an MCP
 * server alone, `mcp__docs`, every tool of that server, as in Claude Code's
 * own rules, and a rule for a command matches when any command in the line,
 * split at its separators (`looseCommandWords`) or read as the shell reads
 * it (`shellCommandWords`), has its words, read loosely (`looselyMatches`,
 * looked for among the commands that can run the rule's program alone,
 * `commandsByProgram`):
 * the program by its name whatever its capitals and folder, the other words
 * in order with any words between them. Every such command has the rule's
 * words in the line's text in order (`wordsInOrder`), so a line without
 * them is not read at all, and one with them that the two readings cannot
 * be made of in `MOST_STEPS` steps, or at all, is held back: more than the
 * readings would hold back, never less. An allow rule matches only:
 *
 * - a request the person could allow by hand on the dashboard right now:
 *   `allowable`, which is the request's own `allow`, worked out by
 *   `shownAsk` in the collector, the one rule for it;
 * - for Bash, one plain command (`plainCommandWords`) whose words are the
 *   rule's, with no other input but `timeout` and `run_in_background`, which
 *   do not change what runs. Any other, such as one that would run it outside
 *   Claude Code's sandbox, leaves it to the person.
 *
 * An allow rule for every tool, or for Bash with no command, never matches,
 * should a list hold one, and nor does one whose command begins with a
 * program that runs another, sends requests or runs the code it is given,
 * such as `sudo`, `curl` or `python`: the rules refuse such a rule when it is
 * written, and a file that holds one is read as no rule at all, nor one for
 * a package manager or a build tool that does not name its subcommand, such
 * as `npm:*` (`needsItsSubcommand`). Nor does an allow rule ever answer a
 * command that runs code through a subcommand, such as `npm exec`
 * (`runsCodeBySubcommand`), or runs a program named in an option, such as
 * `go test -exec` (`runsAProgramByOption`), a command that names Agent
 * Lookout's own files or a folder above them (`namesOwnFiles`), or any
 * command of a session whose folder is one of those (`folderReachesOwnFiles`):
 * each could change the rules.
 */

/** A request, as much of it as the rules read. */
export interface RuleRequest {
  tool: string;
  /** For Bash: the whole command, as shown. */
  command?: string;
  /** For Bash: the names of its other inputs, such as `run_in_background`. */
  inputNames: readonly string[];
  /** Whether the person could allow it by hand on the dashboard now. */
  allowable: boolean;
  /** Agent Lookout's own settings file and socket, which no allowed command may name. */
  ownPaths?: readonly string[];
  /** The session's folder, when known: a path in the command that climbs is read from there too. */
  folder?: string;
}

/** The decision, and the rule that made it. */
export interface RuleVerdict {
  decision: RuleDecision;
  rule: PermissionRule;
}

/** The other inputs of a Bash request an allow rule may answer: they change nothing of what runs. */
export const INPUTS_AN_ALLOW_RULE_TAKES: readonly string[] = ["timeout", "run_in_background"];

/** The order the kinds of rule are tried in. */
const ORDER: readonly RuleDecision[] = ["deny", "ask", "allow"];

/** Whether a deny or an ask rule names the request's tool: that tool, every tool, or its MCP server. */
function toolMatches(rule: PermissionRule, request: RuleRequest): boolean {
  if (rule.tool === EVERY_TOOL || rule.tool === request.tool) return true;
  return isServerName(rule.tool) && request.tool.startsWith(`${rule.tool}${MCP_SEPARATOR}`);
}

/**
 * The commands of the request's command, one reading of it, made at most
 * once, by the programs they can run, or null when it cannot be made in the
 * steps left, or at all.
 */
type Reading = () => CommandsByProgram | null;

/** A reading made the first time it is asked for, and kept, by the programs its commands can run. */
function once(read: () => string[][]): Reading {
  let made: { commands: CommandsByProgram | null } | undefined;
  return () => {
    if (made === undefined) {
      try {
        made = { commands: commandsByProgram(read()) };
      } catch {
        made = { commands: null };
      }
    }
    return made.commands;
  };
}

/** The request's command as the deny and ask rules read it, each part made once for all of them. */
interface Line {
  /** Its text with the marks a reading can take out of a word taken out (`unmarkedLine`). */
  unmarked: () => string;
  /** The same after decoding `$'…'` escapes and stripping inline expansions (`strippedUnmarkedLine`). */
  stripped: () => string;
  /** Its two readings, the second made only when a rule needs it. */
  readings: readonly Reading[];
}

/**
 * Whether a deny or an ask rule takes the request: loosely, by the words of
 * any command in it, of the first reading and, only when that has none, of
 * the second. Neither reading is made of a line without the rule's words in
 * order, and a line with them that a reading cannot be made of is held back.
 */
function holdsBack(rule: PermissionRule, request: RuleRequest, line: Line): boolean {
  if (!toolMatches(rule, request)) return false;
  if (rule.command === undefined) return true;
  if (request.tool !== COMMAND_TOOL || request.command === undefined) return false;
  const wanted = ruleCommandOf(rule.command);
  // No command of either reading has the rule's words unless the line has them in order.
  if (!wordsInOrder(wanted, line.unmarked())) {
    const stripped = line.stripped();
    if (stripped === "" || !wordsInOrder(wanted, stripped)) return false;
  }
  for (const read of line.readings) {
    const commands = read();
    // Too long to read, or not to be read at all: held back by its words in order alone.
    if (commands === null || looselyMatchesAny(wanted, commands)) return true;
  }
  return false;
}

/**
 * Whether an allow rule's words are the request's: strictly. Its tool is the
 * request's own: an MCP server alone never allows, should a file hold such a
 * rule.
 */
function lets(rule: PermissionRule, request: RuleRequest): boolean {
  if (rule.tool === EVERY_TOOL || isServerName(rule.tool)) return false;
  if (rule.tool !== request.tool) return false;
  if (request.tool !== COMMAND_TOOL) return rule.command === undefined;
  if (rule.command === undefined || request.command === undefined) return false;
  const wanted = ruleCommandOf(rule.command);
  const [program = ""] = wanted.words;
  if (runsAnotherCommand(program) || sendsOrRunsCode(program)) return false;
  if (needsItsSubcommand(wanted.words)) return false;
  return wordsMatch(wanted, request.command.split(" "));
}

/**
 * Whether any allow rule may answer the request, whatever it says: only what
 * could be allowed by hand, and of commands only a plain one that could not
 * change the rules.
 */
function mayBeLet(request: RuleRequest): boolean {
  if (!request.allowable) return false;
  if (request.tool !== COMMAND_TOOL || request.command === undefined) return true;
  if (!request.inputNames.every((name) => INPUTS_AN_ALLOW_RULE_TAKES.includes(name))) return false;
  const words = plainCommandWords(request.command);
  if (words === null || runsCodeBySubcommand(words) || runsAProgramByOption(words)) return false;
  const own = request.ownPaths ?? [];
  if (request.folder !== undefined && folderReachesOwnFiles(request.folder, own)) return false;
  return !namesOwnFiles(words, own, request.folder);
}

/** The rule that decides the request, deny first, then ask, then allow, or null when none does. */
export function decideByRules(
  rules: readonly PermissionRule[],
  request: RuleRequest,
): RuleVerdict | null {
  // The two readings of the line, each made once for all the rules and the
  // second only when a rule needs it, with their steps from one budget: a
  // command found by either is held back.
  const command = request.command ?? "";
  const budget = readingBudget();
  let unmarked: string | undefined;
  let stripped: string | undefined;
  const line: Line = {
    unmarked: () => (unmarked ??= unmarkedLine(command)),
    stripped: () => (stripped ??= strippedUnmarkedLine(command)),
    readings: [
      once(() => looseReading(command, budget)),
      once(() => shellCommandWords(command, budget)),
    ],
  };
  for (const decision of ORDER) {
    const rule = rules.find(
      (candidate) =>
        candidate.decision === decision &&
        (decision === "allow" ? lets(candidate, request) : holdsBack(candidate, request, line)),
    );
    // Last, and once for all the rules, since it reads every path of the command.
    if (rule !== undefined && (decision !== "allow" || mayBeLet(request)))
      return { decision, rule };
  }
  return null;
}
