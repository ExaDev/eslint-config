// The one options shape shared by all three workspace-architecture rules (no-uphill-dependency, no-dependency-cycle, package-name-mirrors-path), so a consumer configures the workspace once and passes the identical object to each rule (or once to workspaceArchitectureConfig(), which wires all three). See the package's docs/workspace-architecture.md for the option-by-option reasoning; this file is the schema and the runtime reader, not the policy.

import { assertIsError, regExpConstructorContext } from './workspace-errors';
import { isRecord } from '../is-record';
import { hasOnlyKeys } from './option-keys';
import {
  readAllow,
  readDependencyConstraints,
  readDevOnly,
  readExemptTargetGroups,
  readRequiredFiles,
  readRequiredScripts,
  workspaceConstraintOptionsSchema,
  type AllowedEdge,
  type DependencyConstraint,
  type ExemptTargetGroup,
  type PackageSelector,
  type RequiredFiles,
  type RequiredScripts,
} from './workspace-constraint-options';

export interface SliceBySegment {
  readonly segment: number;
}

export interface SliceByNamePrefix {
  readonly namePrefix: true;
}

/**
 * A group's own sub-partition, used by the crossSlice check: two packages in the same or a differently-ranked group but different slices (two feature verticals, say) are still isolated from each other. 'segment' reads the slice value directly from the package's own path (the Nth path segment after the group's own root); 'namePrefix' is for a group with no such structure of its own (a flat targets/ directory) whose packages instead take their slice from whichever OTHER group's already-observed slice value prefixes their own declared name.
 */
export type SliceSpec = SliceBySegment | SliceByNamePrefix;

export type NamingStrategy = 'drop-group' | 'keep-group' | 'basename';

export interface GroupSpec {
  readonly name: string;
  // The group's own root path relative to the workspace root, defaulting to `name` when omitted (the common case: a group named "core" rooted at "core/").
  readonly path?: string;
  // This group's rank in the group-rank model. Omitted entirely in a pure name-role model, where every package's rank instead comes from `nameRanks`/`defaultRank`.
  readonly rank?: number;
  readonly slice?: SliceSpec;
  // How package-name-mirrors-path derives this group's own expected package name from a package's path. Defaults to 'drop-group'. See expectedPackageName in workspace-checks.ts for the exact per-strategy derivation.
  readonly naming?: NamingStrategy;
}

export interface RankRule {
  // A regular expression's own source text, tested against a package's declared name. The name-role model's own rank-by-name-pattern classification (a package ending "-contract" is always rank 0, say), checked in array order with the first match winning.
  readonly pattern: string;
  readonly rank: number;
}

export interface RankSkipOptions {
  // A dependency's rank may sit at most this many ranks below the dependant's own rank (checked as `self.rank - dependency.rank > maxDistance`): 1 allows only the immediately lower rank, 0 allows only the same rank as the dependant. Exceeding it, when the dependency's rank is not in exemptRanks, is a rankSkip violation.
  readonly maxDistance: number;
  // Ranks that may always be depended on directly regardless of distance. A pure, dependency-light contract layer, most often rank 0, is the usual case: it is meant to be reachable from anywhere.
  readonly exemptRanks: readonly number[];
}

export interface NamingOptions {
  // The package name prefix (such as "@acme"), joined to the derived path segments with "/". Omitted entirely, package-name-mirrors-path checks an unscoped name.
  readonly scope?: string;
  // Joins a group's own derived path segments together. Defaults to "-".
  readonly separator?: string;
}

export interface WorkspaceArchitectureOptions {
  // The workspace root directory. Defaults to the nearest ancestor of the linted file that owns a pnpm-workspace.yaml, resolved per lint run by workspace-graph.ts (not by this reader, which has no filename to search from).
  readonly root?: string;
  // Workspace package globs, pnpm-workspace.yaml dialect ('*', '**', '!'-prefixed excludes). Defaults to that file's own top-level "packages:" block sequence.
  readonly packages?: readonly string[];
  // package.json fields read as a package's declared dependencies. Defaults to ['dependencies'] (see DEFAULT_DEPENDENCY_FIELDS/resolveDependencyFields below): devDependencies are deliberately excluded by default, since nothing SHIPS depending on them and a test-only edge to a higher rank is an accepted carve-out (see the rankSkip/uphill checks' own reasoning).
  readonly dependencyFields?: readonly string[];
  readonly groups: readonly GroupSpec[];
  // The name-role model: first pattern match wins, checked before a package's group.rank. Omitted entirely in a pure group-rank model.
  readonly nameRanks?: readonly RankRule[];
  // The rank a package gets when neither nameRanks nor its own group declares one. Omitted, an unranked package is a genuine misconfiguration (see deriveRank in workspace-graph.ts).
  readonly defaultRank?: number;
  readonly rankSkip?: RankSkipOptions;
  // Group name pairs forbidden from depending on each other in EITHER direction, on top of (not instead of) the rank/slice checks above, for two groups whose ranks alone do not separate them (two groups sharing a rank, each meant to stay a self-contained module boundary, say).
  readonly isolatedGroups?: readonly (readonly [string, string])[];
  // Enables package-name-mirrors-path. Omitted entirely (the default), that rule is a no-op: an opt-in feature, not an always-on one, since a workspace with an established naming convention this rule cannot express should not be forced to adopt one that fits.
  readonly naming?: NamingOptions;
  // Documented exceptions to the direction and isolation checks of no-uphill-dependency, one per edge, each with a required reason. An entry that no longer matches a declared dependency, or matches one the checks would have allowed anyway, is itself reported. no-dependency-cycle ignores this option: an allowed edge still may not close a cycle.
  readonly allow?: readonly AllowedEdge[];
  // Groups whose incoming edges are exempt from no-uphill-dependency's checks when declared under the listed dependency fields (a shared test-database package consumed as a devDependency by every layer, say).
  readonly exemptTargetGroups?: readonly ExemptTargetGroup[];
  // Selector-based limits on which workspace packages a selected source package may depend on, checked by no-uphill-dependency beside the rank, slice and isolation checks and excused per edge by `allow` like them.
  readonly dependencyConstraints?: readonly DependencyConstraint[];
  // Enables package-has-files: files that must exist in every package the selector matches.
  readonly requiredFiles?: readonly RequiredFiles[];
  // Enables dev-dependency-only: packages that may appear only under devDependencies of other workspace packages.
  readonly devOnly?: readonly PackageSelector[];
  // Enables required-scripts: scripts that must exist, optionally with constrained content, in every package the selector matches.
  readonly requiredScripts?: readonly RequiredScripts[];
}

export const workspaceArchitectureOptionsSchema = {
  type: 'object',
  properties: {
    root: { type: 'string' },
    packages: { type: 'array', items: { type: 'string' } },
    dependencyFields: { type: 'array', items: { type: 'string' } },
    groups: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          path: { type: 'string' },
          rank: { type: 'integer' },
          slice: {
            oneOf: [
              { type: 'object', properties: { segment: { type: 'integer', minimum: 0 } }, required: ['segment'], additionalProperties: false },
              { type: 'object', properties: { namePrefix: { const: true } }, required: ['namePrefix'], additionalProperties: false },
            ],
          },
          naming: { type: 'string', enum: ['drop-group', 'keep-group', 'basename'] },
        },
        required: ['name'],
        additionalProperties: false,
      },
    },
    nameRanks: {
      type: 'array',
      items: {
        type: 'object',
        properties: { pattern: { type: 'string' }, rank: { type: 'integer' } },
        required: ['pattern', 'rank'],
        additionalProperties: false,
      },
    },
    defaultRank: { type: 'integer' },
    rankSkip: {
      type: 'object',
      properties: {
        maxDistance: { type: 'integer', minimum: 0 },
        exemptRanks: { type: 'array', items: { type: 'integer' } },
      },
      required: ['maxDistance', 'exemptRanks'],
      additionalProperties: false,
    },
    isolatedGroups: {
      // uniqueItems on the pair itself rejects ['core', 'core']: a group can never be declared isolated from its own self, and a pair whose two members are identical would otherwise turn every intra-group dependency into a false isolatedGroup violation.
      type: 'array',
      items: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2, uniqueItems: true },
    },
    naming: {
      type: 'object',
      properties: { scope: { type: 'string' }, separator: { type: 'string' } },
      additionalProperties: false,
    },
    ...workspaceConstraintOptionsSchema,
  },
  required: ['groups'],
  additionalProperties: false,
} as const;

/**
 * Exported so a test can assert the EXACT message (not a loose substring pattern that a genuinely different, accidental crash elsewhere in this function could also satisfy, an unrelated "Cannot read properties of null" TypeError included, since both happen to mention a property named "groups").
 */
export const MISCONFIGURATION_MESSAGE =
  'exadev workspace architecture rules require options: { groups: [{ name }, ...], ... }. See the "Workspace architecture" page of the @exadev/eslint-config docs (docs/workspace-architecture.md).';

function fail(): never {
  throw new Error(MISCONFIGURATION_MESSAGE);
}

// Every key this reader recognises at each level it validates, checked against the object's own actual keys so an unknown or misspelled one (a typo'd "rankskip" alongside, or instead of, the real "rankSkip") fails loudly here rather than being silently dropped by the whitelisted reconstruction below and never reaching ESLint's own schema at all (workspaceArchitectureConfig builds its rule options by calling this reader on the caller's raw object BEFORE that validation ever sees it; see readWorkspaceArchitectureOptions' own doc comment).
const TOP_LEVEL_KEYS = ['root', 'packages', 'dependencyFields', 'groups', 'nameRanks', 'defaultRank', 'rankSkip', 'isolatedGroups', 'naming', 'allow', 'exemptTargetGroups', 'dependencyConstraints', 'requiredFiles', 'devOnly', 'requiredScripts'] as const;
const GROUP_KEYS = ['name', 'path', 'rank', 'slice', 'naming'] as const;
const RANK_RULE_KEYS = ['pattern', 'rank'] as const;
const RANK_SKIP_KEYS = ['maxDistance', 'exemptRanks'] as const;
const NAMING_KEYS = ['scope', 'separator'] as const;

function asOptionalString(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') fail();

  return value;
}

// A plain integer check, not a non-negative one: a rank is a position in a total order (name-role or group-rank), and nothing about that ordering itself requires every rank to start at or above zero, only that each one be a genuine whole step rather than a fraction that could sit between two configured ranks with no dependency ever actually landing on it. No separate `typeof value === 'number'` guard: Number.isInteger itself already returns false for any non-number input (it never throws or coerces), so that guard would only ever agree with what Number.isInteger already decides.
function isInteger(value: unknown): value is number {
  return Number.isInteger(value);
}

function asOptionalInteger(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (!isInteger(value)) fail();

  return value;
}

function asOptionalStringArray(value: unknown): readonly string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) fail();

  return value;
}

const SLICE_BY_SEGMENT_KEYS = ['segment'] as const;
const SLICE_BY_NAME_PREFIX_KEYS = ['namePrefix'] as const;

// A non-negative integer: SliceBySegment's own "segment" is always used as an array index (the Nth path segment after a group's own root, sliceBySegment in workspace-graph.ts), where a negative or fractional value can never be a real index at all. Both the schema above and this reader enforce the identical bound, so a malformed segment fails loudly here or through ESLint's own schema validation, whichever sees it first, rather than silently resolving to "no slice at all" (an index expression that can never match a real array position simply reads undefined, disabling crossSlice for that whole group without saying why).
function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isSliceSpec(value: unknown): value is SliceSpec {
  if (!isRecord(value)) return false;
  // hasOnlyKeys is what rejects a slice carrying BOTH "segment" and "namePrefix", or either alongside some other unknown property: without it, `{ segment: 0, namePrefix: true }` reads as a valid SliceBySegment, silently dropping the extra key exactly as readWorkspaceArchitectureOptions' own module doc comment says this whole reader is meant never to do at any level it validates.
  if ('segment' in value) return hasOnlyKeys(value, SLICE_BY_SEGMENT_KEYS) && isNonNegativeInteger(value['segment']);

  // No separate "'namePrefix' in value" guard here: `value['namePrefix'] === true` can only ever be true when "namePrefix" genuinely is a key (reading a property that was never set reads undefined, never true), so a guard re-deriving that exact same fact first would be a no-op every real input could ever exercise, not a real branch.
  return hasOnlyKeys(value, SLICE_BY_NAME_PREFIX_KEYS) && value['namePrefix'] === true;
}

function isNamingStrategy(value: unknown): value is NamingStrategy {
  return value === 'drop-group' || value === 'keep-group' || value === 'basename';
}

function isGroupSpec(value: unknown): value is GroupSpec {
  if (!isRecord(value)) return false;
  if (!hasOnlyKeys(value, GROUP_KEYS)) return false;
  if (typeof value['name'] !== 'string') return false;
  const { path, rank, slice, naming } = value;
  if (path !== undefined && typeof path !== 'string') return false;
  if (rank !== undefined && !isInteger(rank)) return false;
  if (slice !== undefined && !isSliceSpec(slice)) return false;
  if (naming !== undefined && !isNamingStrategy(naming)) return false;

  return true;
}

function asGroupSpecArray(value: unknown): readonly GroupSpec[] {
  if (!Array.isArray(value) || !value.every(isGroupSpec)) fail();

  return value;
}

/**
 * The first group name declared more than once in `groups`, or undefined when every name is unique. Every one of this package's own by-name lookups (package-name-mirrors-path's own `options.groups.find`, isolatedGroups' own membership check just below, deriveRank's own `group.rank` read via findOwningGroup) assumes a group name identifies exactly one GroupSpec; a duplicate silently lets whichever entry `Array.prototype.find` happens to return first win, checking a package against the WRONG group's own path prefix or naming strategy without either group's author ever being told the name collided. Exported for direct testing independent of readWorkspaceArchitectureOptions' own full validation pipeline.
 */
export function findDuplicateGroupName(groups: readonly GroupSpec[]): string | undefined {
  const seen = new Set<string>();
  for (const group of groups) {
    if (seen.has(group.name)) return group.name;
    seen.add(group.name);
  }

  return undefined;
}

function isRankRule(value: unknown): value is RankRule {
  return isRecord(value) && hasOnlyKeys(value, RANK_RULE_KEYS) && typeof value['pattern'] === 'string' && isInteger(value['rank']);
}

// Compiling every nameRanks pattern here, immediately, rather than leaving the first bad one to surface later from deriveRank as a bare "Invalid regular expression: /(/u" with no mention of which option, or which pattern, produced it: this is the one place that has both the pattern's own text and the "nameRanks" option name still in scope to name in the error.
function validateRankRulePatterns(rankRules: readonly RankRule[]): void {
  for (const rule of rankRules) {
    try {
      // The compiled RegExp itself is discarded: this call exists purely for the SyntaxError an invalid pattern throws, checked once up front rather than only when deriveRank in workspace-graph.ts later compiles its own copy per check.
      void RegExp(rule.pattern, 'u');
    } catch (error) {
      assertIsError(error, regExpConstructorContext(rule.pattern));
      throw new Error(`@exadev/eslint-config: "nameRanks" pattern "${rule.pattern}" is not a valid regular expression: ${error.message}`, { cause: error });
    }
  }
}

function asOptionalRankRuleArray(value: unknown): readonly RankRule[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.every(isRankRule)) fail();
  validateRankRulePatterns(value);

  return value;
}

function isRankSkipOptions(value: unknown): value is RankSkipOptions {
  if (!isRecord(value)) return false;
  if (!hasOnlyKeys(value, RANK_SKIP_KEYS)) return false;
  if (!isNonNegativeInteger(value['maxDistance'])) return false;
  const { exemptRanks } = value;

  return Array.isArray(exemptRanks) && exemptRanks.every(isInteger);
}

function asOptionalRankSkip(value: unknown): RankSkipOptions | undefined {
  if (value === undefined) return undefined;
  if (!isRankSkipOptions(value)) fail();

  return value;
}

function isIsolatedGroupPair(value: unknown): value is readonly [string, string] {
  return Array.isArray(value) && value.length === 2 && typeof value[0] === 'string' && typeof value[1] === 'string';
}

function asOptionalIsolatedGroups(value: unknown): readonly (readonly [string, string])[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.every(isIsolatedGroupPair)) fail();

  return value;
}

function isNamingOptions(value: unknown): value is NamingOptions {
  if (!isRecord(value)) return false;
  if (!hasOnlyKeys(value, NAMING_KEYS)) return false;
  const { scope, separator } = value;
  if (scope !== undefined && typeof scope !== 'string') return false;

  return separator === undefined || typeof separator === 'string';
}

function asOptionalNaming(value: unknown): NamingOptions | undefined {
  if (value === undefined) return undefined;
  if (!isNamingOptions(value)) fail();

  return value;
}

/**
 * The single source of truth for "dependencyFields omitted" everywhere this package reads a workspace package's own declared dependencies, so every call site (the graph builder, and each of the three rules' own collectTopLevelDependencies call) agrees on the same default array, not three separately-written literals that could drift.
 */
export const DEFAULT_DEPENDENCY_FIELDS: readonly string[] = ['dependencies'];

/**
 * The runtime safety net behind workspaceArchitectureOptionsSchema above: ESLint's own schema validation does run whenever the config is used in a real lint (rejecting malformed rule options there too, the same division of labour barrel-policy.ts's readMode establishes for its own, much smaller options shape), but workspaceArchitectureConfig() (src/workspace-architecture.ts) builds its rule options by calling this reader on the caller's raw object BEFORE that validation ever inspects it, and previously reconstructed a whitelisted object that silently dropped any unknown or misspelled top-level key rather than rejecting it, leaving ESLint's own schema nothing left to catch. This reader now rejects an unknown key at every level it validates (top level, group, slice, rankSkip, naming, nameRanks entries) itself, so a genuinely malformed options object still fails loudly and specifically here, whichever entry point it arrives through, rather than crashing later with a confusing TypeError deep inside graph construction or being silently ignored.
 */
export function readWorkspaceArchitectureOptions(options: unknown): WorkspaceArchitectureOptions {
  if (!isRecord(options)) fail();
  if (!hasOnlyKeys(options, TOP_LEVEL_KEYS)) fail();

  const groups = asGroupSpecArray(options['groups']);
  const duplicateGroupName = findDuplicateGroupName(groups);
  if (duplicateGroupName !== undefined) {
    throw new Error(
      `@exadev/eslint-config: "groups" declares more than one group named "${duplicateGroupName}". Every group name must be unique: package-name-mirrors-path and isolatedGroups both resolve a group by name, and a duplicate would silently pick whichever entry is declared first.`,
    );
  }
  const root = asOptionalString(options['root']);
  const packages = asOptionalStringArray(options['packages']);
  const dependencyFields = asOptionalStringArray(options['dependencyFields']);
  const nameRanks = asOptionalRankRuleArray(options['nameRanks']);
  const defaultRank = asOptionalInteger(options['defaultRank']);
  const rankSkip = asOptionalRankSkip(options['rankSkip']);
  const isolatedGroups = asOptionalIsolatedGroups(options['isolatedGroups']);
  const naming = asOptionalNaming(options['naming']);
  const constraintContext = { groupNames: new Set(groups.map((group) => group.name)), dependencyFields: dependencyFields ?? DEFAULT_DEPENDENCY_FIELDS };
  const { allow, exemptTargetGroups, dependencyConstraints, requiredFiles, devOnly, requiredScripts } = options;

  if (isolatedGroups !== undefined) {
    const groupNames = new Set(groups.map((group) => group.name));
    for (const [first, second] of isolatedGroups) {
      if (!groupNames.has(first) || !groupNames.has(second)) {
        throw new Error(
          `@exadev/eslint-config: "isolatedGroups" names a group not declared in "groups" (["${first}", "${second}"]). Every isolatedGroups pair must name two of this workspace's own declared groups.`,
        );
      }
      // A group can never be declared isolated from its own self: turned into isolatedGroup violations, every dependency between two packages in that SAME group would be reported, since isIsolatedPair (workspace-checks.ts) matches a pair in either order.
      if (first === second) {
        throw new Error(`@exadev/eslint-config: "isolatedGroups" pair ["${first}", "${second}"] names the same group twice. A group cannot be isolated from itself.`);
      }
    }
  }

  return {
    ...(root !== undefined && { root }),
    ...(packages !== undefined && { packages }),
    ...(dependencyFields !== undefined && { dependencyFields }),
    groups,
    ...(nameRanks !== undefined && { nameRanks }),
    ...(defaultRank !== undefined && { defaultRank }),
    ...(rankSkip !== undefined && { rankSkip }),
    ...(isolatedGroups !== undefined && { isolatedGroups }),
    ...(naming !== undefined && { naming }),
    ...(allow !== undefined && { allow: readAllow(allow) }),
    ...(exemptTargetGroups !== undefined && { exemptTargetGroups: readExemptTargetGroups(exemptTargetGroups, constraintContext) }),
    ...(dependencyConstraints !== undefined && { dependencyConstraints: readDependencyConstraints(dependencyConstraints, constraintContext) }),
    ...(requiredFiles !== undefined && { requiredFiles: readRequiredFiles(requiredFiles, constraintContext) }),
    ...(devOnly !== undefined && { devOnly: readDevOnly(devOnly, constraintContext) }),
    ...(requiredScripts !== undefined && { requiredScripts: readRequiredScripts(requiredScripts, constraintContext) }),
  };
}

export function resolveDependencyFields(options: Pick<WorkspaceArchitectureOptions, 'dependencyFields'>): readonly string[] {
  return options.dependencyFields ?? DEFAULT_DEPENDENCY_FIELDS;
}
