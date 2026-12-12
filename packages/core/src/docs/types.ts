import type { ExtractedFields, ResolvedFieldMeta } from "../core/schema-extractor.js";
import type { AnyCommand, ArgsSchema, Example } from "../types.js";
import type { ArgsShape, ArgsTableOptions } from "./render-args.js";

/** Heading level for markdown headings (1-6) */
export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Options for rendering command index
 */
export type CommandIndexOptions = {
  /** Base heading level (default: 3, which renders as ###) */
  headingLevel?: HeadingLevel;
  /** Only include leaf commands (commands without subcommands). Default: true */
  leafOnly?: boolean;
};

/**
 * Command information for rendering
 */
export interface CommandInfo {
  /** Command name */
  name: string;
  /** Command description */
  description?: string | undefined;
  /** Alternative names (aliases) for this command */
  aliases?: string[] | undefined;
  /** Full command path (e.g., "my-cli config get") */
  fullCommandPath: string;
  /** Command path relative to root (e.g., "" for root, "config" for subcommand) */
  commandPath: string;
  /** Command depth (1 for root commands, 2 for subcommands, etc.) */
  depth: number;
  /** Positional arguments */
  positionalArgs: ResolvedFieldMeta[];
  /** Options (non-positional arguments) */
  options: ResolvedFieldMeta[];
  /** Subcommand information */
  subCommands: SubCommandInfo[];
  /** Extracted field information from schema */
  extracted: ExtractedFields | null;
  /** Original command object */
  command: AnyCommand;
  /** Additional notes */
  notes?: string | undefined;
  /** File path where this command is rendered (for cross-file links) */
  filePath?: string | undefined;
  /** Map of command path to file path (for cross-file links) */
  fileMap?: Record<string, string> | undefined;
  /** Example definitions from command */
  examples?: Example[] | undefined;
  /** Example execution results (populated when examples are executed) */
  exampleResults?: ExampleExecutionResult[] | undefined;
  /** Path to root document file (for global options link generation) */
  rootDocPath?: string | undefined;
  /** Whether global options exist (for global options link generation) */
  hasGlobalOptions?: boolean;
}

/**
 * Subcommand information
 */
export interface SubCommandInfo {
  /** Subcommand name */
  name: string;
  /** Subcommand description */
  description?: string | undefined;
  /** Alternative names (aliases) for this subcommand */
  aliases?: string[] | undefined;
  /** Full command path */
  fullPath: string[];
}

/**
 * Example execution result
 */
export interface ExampleExecutionResult {
  /** Command arguments that were executed */
  cmd: string;
  /** Description of the example */
  desc: string;
  /** Expected output (if defined in example) */
  expectedOutput?: string | undefined;
  /** Captured stdout */
  stdout: string;
  /** Captured stderr */
  stderr: string;
  /** Whether execution was successful */
  success: boolean;
}

/**
 * Example execution config for a specific command path
 * If a command path is specified in ExampleConfig, its examples will be executed
 */
export interface ExampleCommandConfig {
  /** Mock setup before running examples */
  mock?: () => void | Promise<void>;
  /** Mock cleanup after running examples */
  cleanup?: () => void | Promise<void>;
  /** Dependencies the examples' commands receive as `args.$deps` (see `RunCommandOptions.deps`) */
  deps?: unknown;
}

/**
 * Example execution configuration
 * Key is command path (e.g., "", "config", "config get")
 * All specified command paths will have their examples executed
 *
 * @example
 * // With mock setup
 * { "": { mock: () => mockFs(), cleanup: () => restoreFs() } }
 *
 * // Without mock (just execute)
 * { "user": true }
 */
export type ExampleConfig = Record<string, ExampleCommandConfig | true>;

/**
 * Render function type for custom markdown generation
 */
export type RenderFunction = (info: CommandInfo) => string;

/**
 * Section render function type (legacy)
 * @param defaultContent - The default rendered content for this section
 * @param info - Command information
 * @returns The final content to render (return empty string to hide section)
 * @deprecated Use context-based render functions instead
 */
export type SectionRenderFunction = (defaultContent: string, info: CommandInfo) => string;

/**
 * Render options for options/arguments
 */
export interface RenderContentOptions {
  /** Style for rendering */
  style?: "table" | "list";
  /** Include heading (default: true) */
  withHeading?: boolean;
}

/**
 * Options render context
 */
export interface OptionsRenderContext {
  /** Options to render */
  options: ResolvedFieldMeta[];
  /** Render function that accepts options and optional rendering options */
  render: (options: ResolvedFieldMeta[], opts?: RenderContentOptions) => string;
  /** Heading prefix (e.g., "###") */
  heading: string;
  /** Command information */
  info: CommandInfo;
}
export type OptionsRenderFunction = (context: OptionsRenderContext) => string;

/**
 * Arguments render context
 */
export interface ArgumentsRenderContext {
  /** Arguments to render */
  args: ResolvedFieldMeta[];
  /** Render function that accepts arguments and optional rendering options */
  render: (args: ResolvedFieldMeta[], opts?: RenderContentOptions) => string;
  /** Heading prefix (e.g., "###") */
  heading: string;
  /** Command information */
  info: CommandInfo;
}
export type ArgumentsRenderFunction = (context: ArgumentsRenderContext) => string;

/**
 * Subcommands render options
 */
export interface SubcommandsRenderOptions {
  /** Generate anchor links */
  generateAnchors?: boolean;
  /** Include heading (default: true) */
  withHeading?: boolean;
}

/**
 * Subcommands render context
 */
export interface SubcommandsRenderContext {
  /** Subcommands to render */
  subcommands: SubCommandInfo[];
  /** Render function that accepts subcommands and optional rendering options */
  render: (subcommands: SubCommandInfo[], opts?: SubcommandsRenderOptions) => string;
  /** Heading prefix (e.g., "###") */
  heading: string;
  /** Command information */
  info: CommandInfo;
}
export type SubcommandsRenderFunction = (context: SubcommandsRenderContext) => string;

/**
 * Examples render options
 */
export interface ExamplesRenderOptions {
  /** Include heading (default: true) */
  withHeading?: boolean;
  /** Show execution output (default: true when results available) */
  showOutput?: boolean;
  /** Command prefix to prepend to example commands (e.g., "my-cli config get") */
  commandPrefix?: string;
}

/**
 * Examples render context
 */
export interface ExamplesRenderContext {
  /** Examples to render */
  examples: Example[];
  /** Execution results (if examples were executed) */
  results?: ExampleExecutionResult[] | undefined;
  /** Render function that accepts examples, results, and optional rendering options */
  render: (
    examples: Example[],
    results?: ExampleExecutionResult[],
    opts?: ExamplesRenderOptions,
  ) => string;
  /** Heading prefix (e.g., "###") */
  heading: string;
  /** Command information */
  info: CommandInfo;
}
export type ExamplesRenderFunction = (context: ExamplesRenderContext) => string;

/**
 * Simple section render context (for description, usage, notes, footer)
 */
export interface SimpleRenderContext {
  /** Default content */
  content: string;
  /** Heading prefix (e.g., "###") */
  heading: string;
  /** Command information */
  info: CommandInfo;
}
export type SimpleRenderFunction = (context: SimpleRenderContext) => string;

/**
 * Default renderer customization options
 */
export interface DefaultRendererOptions {
  /** Heading level (default: 1) */
  headingLevel?: HeadingLevel;
  /** Option display style */
  optionStyle?: "table" | "list";
  /** Generate anchor links to subcommands */
  generateAnchors?: boolean;
  /** Include subcommand details */
  includeSubcommandDetails?: boolean;
  /**
   * Omit the `<!-- politty:...:start/end -->` section markers from the rendered
   * output. Used by marker-free `files` generation. When markers are omitted the
   * output can only be regenerated wholesale (sections can no longer be located
   * and updated in place), which is exactly how marker-free `files` mode works.
   */
  markerless?: boolean;
  /** Custom renderer for description section */
  renderDescription?: SimpleRenderFunction;
  /** Custom renderer for usage section */
  renderUsage?: SimpleRenderFunction;
  /** Custom renderer for arguments section */
  renderArguments?: ArgumentsRenderFunction;
  /** Custom renderer for options section */
  renderOptions?: OptionsRenderFunction;
  /** Custom renderer for subcommands section */
  renderSubcommands?: SubcommandsRenderFunction;
  /** Custom renderer for notes section */
  renderNotes?: SimpleRenderFunction;
  /** Custom renderer for footer (default content is empty) */
  renderFooter?: SimpleRenderFunction;
  /** Custom renderer for examples section */
  renderExamples?: ExamplesRenderFunction;
}

/**
 * Root document configuration
 * The root document contains global options tables and command index sections.
 */
export interface RootDocConfig {
  /** Output file path */
  path: string;
  /**
   * Global options configuration.
   * ArgsShape directly, or { args, options } for render options.
   */
  globalOptions?: ArgsShape | { args: ArgsShape; options?: ArgsTableOptions };
  /** Heading level for the file header (default: 1) */
  headingLevel?: HeadingLevel;
  /** Index section rendering options */
  index?: CommandIndexOptions;
}

/**
 * Root command customization for the root document.
 * Controls the root document's title, description, header, and footer.
 */
export interface RootCommandInfo {
  /** Title (defaults to command.name) */
  title?: string;
  /** Description (defaults to command.description) */
  description?: string;
  /** Markdown placed after title/description */
  header?: string;
  /** Markdown placed at end of document */
  footer?: string;
}

/**
 * Path configuration for documentation output.
 * Simpler alternative to FileMapping for common patterns.
 *
 * @example
 * // All commands in one file
 * path: "docs/CLI.md"
 *
 * // Split files: root + specific commands in separate files
 * path: { root: "docs/CLI.md", commands: { "build": "docs/build.md" } }
 */
export type PathConfig = string | { root: string; commands?: Record<string, string> };

/**
 * Per-file configuration with custom renderer
 */
export interface FileConfig {
  /** Command paths to include in this file (e.g., ["", "user", "config get"]) */
  commands: string[];
  /** Custom renderer for this file (optional) */
  render?: RenderFunction;
  /** File title (prepended to the file content) */
  title?: string;
  /** File description (added after title) */
  description?: string;
  /** Skip subcommand expansion (commands are used as-is). @internal */
  noExpand?: boolean;
}

/**
 * File mapping configuration
 * Key: output file path (e.g., "docs/cli.md")
 * Value: command paths array or FileConfig object
 *
 * @example
 * // Simple: single file with multiple commands
 * { "docs/cli.md": ["", "user", "config"] }
 *
 * // With custom renderer
 * { "docs/cli.md": { commands: [""], render: customRenderer } }
 */
export type FileMapping = Record<string, string[] | FileConfig>;

/**
 * generateDoc configuration
 */
export interface GenerateDocConfig {
  /** Command to generate documentation for */
  command: AnyCommand;
  /**
   * Root document configuration.
   * The root document contains global options tables and command index sections.
   * Title and description are derived from `command.name` and `command.description`.
   */
  rootDoc?: RootDocConfig;
  /**
   * Path configuration (simpler alternative to files).
   * Mutually exclusive with `files`.
   */
  path?: PathConfig;
  /** File output configuration (command path -> file mapping) */
  files?: FileMapping;
  /** Root command customization (title, description, header, footer) */
  rootInfo?: RootCommandInfo;
  /** Command paths to ignore (including their subcommands) */
  ignores?: string[];
  /** Default renderer options (used when render is not specified per file) */
  format?: DefaultRendererOptions;
  /** Formatter function to apply to generated content before comparison */
  formatter?: FormatterFunction;
  /** Example execution configuration (per command path) */
  examples?: ExampleConfig;
  /**
   * Target command paths to validate (e.g., ["read", "config get"])
   * When specified, only these commands' sections are validated.
   * The full document structure is used to maintain cross-file links.
   * Each target and every command under it must be rendered by some file or
   * template, unless `ignores`, or `politty.exclude` in every template with a
   * placeholder of its parent, leaves it out.
   */
  targetCommands?: string[];
  /**
   * Global args schema (runtime schema alternative).
   * When provided, automatically derives `rootDoc.globalOptions` from this schema.
   */
  globalArgs?: ArgsSchema;
  /**
   * Template-based generation: output file path -> template file path.
   * The template mixes handwritten markdown with {{politty:...}} placeholders.
   * The output file is fully generated from the template and contains no
   * politty markers. Can be combined with `files` or `path`.
   */
  templates?: Record<string, string>;
  /**
   * Declare that you will hand-customize the `files` output.
   *
   * Default `false`: the output is fully generated and regenerated wholesale on
   * every run (with `targetCommands`, only files containing a target command are
   * regenerated, but each such file is rebuilt in full). The output carries no
   * `<!-- politty:...:start/end -->` markers — do not hand-edit it.
   *
   * Set to `true` when you want to hand-edit the output and have politty preserve
   * your edits: generated sections are wrapped in markers and updated in place
   * (with `targetCommands`), and handwritten content between them is kept. When a
   * command in the generated output gains a section the file does not yet have,
   * it is reported as a non-fatal warning (run with `POLITTY_DOCS_DOCTOR=true
   * POLITTY_DOCS_UPDATE=true` to insert it, or leave it removed to opt that
   * section out).
   *
   * This flag does not affect `path`/`rootDoc` output, which always uses markers
   * to inject generated sections into a handwritten file, nor `templates`, which
   * are always fully generated.
   */
  customizable?: boolean;
}

/**
 * generateDoc result
 */
export interface GenerateDocResult {
  /** Whether all files matched or were updated successfully */
  success: boolean;
  /** File processing results */
  files: Array<{
    /** File path */
    path: string;
    /** Status of this file */
    status: "match" | "created" | "updated" | "diff";
    /** Diff content (only when status is "diff") */
    diff?: string | undefined;
  }>;
  /** Error message (when success is false) */
  error?: string | undefined;
}

/**
 * Formatter function type
 * Formats generated content before comparison
 */
export type FormatterFunction = (content: string) => string | Promise<string>;

/**
 * Environment variable name for update mode
 */
export const UPDATE_GOLDEN_ENV = "POLITTY_DOCS_UPDATE";

/**
 * Environment variable name for doctor mode.
 * When enabled alone, detects and reports missing section markers (read-only).
 * When combined with POLITTY_DOCS_UPDATE=true, auto-inserts missing markers.
 */
export const DOCTOR_ENV = "POLITTY_DOCS_DOCTOR";

/**
 * All section types in rendering order
 */
export const SECTION_TYPES = [
  "heading",
  "description",
  "usage",
  "arguments",
  "options",
  "global-options-link",
  "subcommands",
  "examples",
  "notes",
] as const;

/**
 * Section types for command documentation markers
 */
export type SectionType = (typeof SECTION_TYPES)[number];

/**
 * Marker prefix for command section markers in generated documentation
 * Format: <!-- politty:command:<scope>:<type>:start --> ... <!-- politty:command:<scope>:<type>:end -->
 */
export const SECTION_MARKER_PREFIX = "politty:command";

/**
 * Generate start marker for a command section
 */
export function sectionStartMarker(type: SectionType, scope: string): string {
  return `<!-- ${SECTION_MARKER_PREFIX}:${scope}:${type}:start -->`;
}

/**
 * Generate end marker for a command section
 */
export function sectionEndMarker(type: SectionType, scope: string): string {
  return `<!-- ${SECTION_MARKER_PREFIX}:${scope}:${type}:end -->`;
}

/**
 * Marker prefix for global options sections in generated documentation
 * Format: <!-- politty:global-options:start --> ... <!-- politty:global-options:end -->
 */
export const GLOBAL_OPTIONS_MARKER_PREFIX = "politty:global-options";

/**
 * Generate start marker for a global options section
 */
export function globalOptionsStartMarker(): string {
  return `<!-- ${GLOBAL_OPTIONS_MARKER_PREFIX}:start -->`;
}

/**
 * Generate end marker for a global options section
 */
export function globalOptionsEndMarker(): string {
  return `<!-- ${GLOBAL_OPTIONS_MARKER_PREFIX}:end -->`;
}

/**
 * Marker prefix for root header sections in generated documentation
 */
export const ROOT_HEADER_MARKER_PREFIX = "politty:root-header";

export function rootHeaderStartMarker(): string {
  return `<!-- ${ROOT_HEADER_MARKER_PREFIX}:start -->`;
}

export function rootHeaderEndMarker(): string {
  return `<!-- ${ROOT_HEADER_MARKER_PREFIX}:end -->`;
}

/**
 * Marker prefix for root footer sections in generated documentation
 */
export const ROOT_FOOTER_MARKER_PREFIX = "politty:root-footer";

export function rootFooterStartMarker(): string {
  return `<!-- ${ROOT_FOOTER_MARKER_PREFIX}:start -->`;
}

export function rootFooterEndMarker(): string {
  return `<!-- ${ROOT_FOOTER_MARKER_PREFIX}:end -->`;
}

/**
 * Marker prefix for index sections in generated documentation
 * Format: <!-- politty:index:<scope>:start --> ... <!-- politty:index:<scope>:end -->
 */
export const INDEX_MARKER_PREFIX = "politty:index";

/**
 * Generate start marker for an index section
 */
export function indexStartMarker(scope: string): string {
  return `<!-- ${INDEX_MARKER_PREFIX}:${scope}:start -->`;
}

/**
 * Generate end marker for an index section
 */
export function indexEndMarker(scope: string): string {
  return `<!-- ${INDEX_MARKER_PREFIX}:${scope}:end -->`;
}
