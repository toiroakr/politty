import type * as Ast from "typescript/ast";

type AstModule = typeof Ast;

export interface ImportBinding {
  local: string;
  /** Imported name, `"default"`, or `"*"` for a namespace import */
  imported: string;
  typeOnly: boolean;
  specifier: string;
  /** Source text of an import attributes clause (`with { ... }`), if any */
  attributes: string | undefined;
}

/** A module specifier inside copied code, written in the entry's terms. */
export interface SpecifierPiece {
  specifier: string;
  /** Whether it is the argument of an `import()` call, which Node resolves as ESM in any module */
  dynamic: boolean;
}

/** Copied source: text, with the module specifiers it contains kept apart to rewrite. */
export type CodeFragment = (string | SpecifierPiece)[];

interface TopLevelDeclaration {
  start: number;
  code: CodeFragment;
  /** Nodes whose identifiers the copied code references */
  references: Ast.Node[];
  /** The initializer, for a variable */
  initializer: Ast.Expression | undefined;
}

export interface GlobalArgsReference {
  /** The `globalArgs` value, when the call sets one the mapper can read */
  expression: CodeFragment | undefined;
  /** The `deps` value, when the call sets one the mapper can read */
  deps: CodeFragment | undefined;
  imports: ImportBinding[];
  /** Copied top-level declarations, in source order */
  declarations: CodeFragment[];
  /** Names the expression takes from a function or block around the call, which cannot be copied */
  unresolved: string[];
}

const RUN_MAIN = "runMain";
const GLOBAL_ARGS = "globalArgs";
const DEPS = "deps";
/** `runMain(cli, undefined)` uses the default options, as if the argument were left out. */
const UNDEFINED = "undefined";
const EXPORT_PREFIX = /^export\s+(default\s+)?/;

function bindingNames(ast: AstModule, name: Ast.Node | undefined, into: string[] = []): string[] {
  if (!name) return into;
  if (ast.isIdentifier(name)) {
    into.push(name.text);
    return into;
  }
  name.forEachChild((child) => {
    if (ast.isBindingElement(child)) bindingNames(ast, child.name, into);
  });
  return into;
}

class EntryReader {
  readonly imports = new Map<string, ImportBinding>();
  readonly declarations = new Map<string, TopLevelDeclaration[]>();

  constructor(
    readonly ast: AstModule,
    readonly sourceFile: Ast.SourceFile,
  ) {
    for (const statement of sourceFile.statements) this.readStatement(statement);
  }

  /** Source of `node`, split around the module specifiers of `import()` calls and types in it. */
  code(node: Ast.Node): CodeFragment {
    const { ast, sourceFile } = this;
    const literals: { literal: Ast.Node; dynamic: boolean }[] = [];
    const visit = (child: Ast.Node): void => {
      if (
        ast.isImportTypeNode(child) &&
        ast.isLiteralTypeNode(child.argument) &&
        ast.isStringLiteral(child.argument.literal)
      ) {
        literals.push({ literal: child.argument.literal, dynamic: false });
      } else if (
        ast.isCallExpression(child) &&
        child.expression.kind === ast.SyntaxKind.ImportKeyword &&
        child.arguments[0] !== undefined &&
        ast.isStringLiteral(child.arguments[0])
      ) {
        literals.push({ literal: child.arguments[0], dynamic: true });
      }
      child.forEachChild(visit);
    };
    visit(node);
    const code: CodeFragment = [];
    let position = node.getStart(sourceFile);
    for (const { literal, dynamic } of literals.sort((a, b) => a.literal.pos - b.literal.pos)) {
      const start = literal.getStart(sourceFile);
      code.push(sourceFile.text.slice(position, start), {
        specifier: (literal as Ast.StringLiteral).text,
        dynamic,
      });
      position = literal.end;
    }
    code.push(sourceFile.text.slice(position, node.end));
    return code;
  }

  private addDeclaration(names: string[], declaration: TopLevelDeclaration): void {
    for (const name of names) {
      this.declarations.set(name, [...(this.declarations.get(name) ?? []), declaration]);
    }
  }

  private readStatement(statement: Ast.Statement): void {
    const { ast, sourceFile } = this;
    if (ast.isImportDeclaration(statement)) {
      this.readImport(statement);
    } else if (ast.isVariableStatement(statement)) {
      const declare = statement.modifiers?.some(
        (modifier) => modifier.kind === ast.SyntaxKind.DeclareKeyword,
      );
      const list = statement.declarationList;
      const first = list.declarations[0];
      if (!first) return;
      const keyword = sourceFile.text
        .slice(list.getStart(sourceFile), first.getStart(sourceFile))
        .trim();
      for (const declaration of list.declarations) {
        this.addDeclaration(bindingNames(ast, declaration.name), {
          start: declaration.getStart(sourceFile),
          code: [`export ${declare ? "declare " : ""}${keyword} `, ...this.code(declaration), ";"],
          references: [declaration.name, declaration.type, declaration.initializer].filter(
            (node) => node !== undefined,
          ),
          initializer: ast.isIdentifier(declaration.name) ? declaration.initializer : undefined,
        });
      }
    } else if (
      ast.isFunctionDeclaration(statement) ||
      ast.isClassDeclaration(statement) ||
      ast.isEnumDeclaration(statement) ||
      ast.isInterfaceDeclaration(statement) ||
      ast.isTypeAliasDeclaration(statement)
    ) {
      const name = statement.name;
      if (!name || !ast.isIdentifier(name)) return;
      const [head, ...rest] = this.code(statement);
      this.addDeclaration([name.text], {
        start: statement.getStart(sourceFile),
        code: [
          typeof head === "string" ? `export ${head.replace(EXPORT_PREFIX, "")}` : head!,
          ...rest,
        ],
        references: [statement],
        initializer: undefined,
      });
    }
  }

  private readImport(statement: Ast.ImportDeclaration): void {
    const { ast } = this;
    const clause = statement.importClause;
    if (!clause || !ast.isStringLiteral(statement.moduleSpecifier)) return;
    const base = {
      specifier: statement.moduleSpecifier.text,
      attributes: statement.attributes
        ? this.sourceFile.text.slice(
            statement.attributes.getStart(this.sourceFile),
            statement.attributes.end,
          )
        : undefined,
    };
    const clauseTypeOnly = clause.phaseModifier === ast.SyntaxKind.TypeKeyword;
    if (clause.name) {
      this.imports.set(clause.name.text, {
        ...base,
        local: clause.name.text,
        imported: "default",
        typeOnly: clauseTypeOnly,
      });
    }
    const bindings = clause.namedBindings;
    if (!bindings) return;
    if (ast.isNamespaceImport(bindings)) {
      this.imports.set(bindings.name.text, {
        ...base,
        local: bindings.name.text,
        imported: "*",
        typeOnly: clauseTypeOnly,
      });
      return;
    }
    for (const element of bindings.elements) {
      this.imports.set(element.name.text, {
        ...base,
        local: element.name.text,
        imported: (element.propertyName ?? element.name).text,
        typeOnly: clauseTypeOnly || element.isTypeOnly,
      });
    }
  }
}

function sameSpan(a: Ast.Node | undefined, b: Ast.Node): boolean {
  return a !== undefined && a.pos === b.pos && a.end === b.end;
}

/** Whether an identifier names a value or type, rather than a member or a declaration. */
function isReference(ast: AstModule, node: Ast.Identifier): boolean {
  const parent = node.parent as Ast.Node & {
    name?: Ast.Node;
    label?: Ast.Node;
    propertyName?: Ast.Node;
  };
  if (ast.isShorthandPropertyAssignment(parent)) return true;
  if (ast.isQualifiedName(parent)) return !sameSpan(parent.right, node);
  if (ast.isPropertyAccessExpression(parent)) return !sameSpan(parent.name, node);
  return (
    !sameSpan(parent.name, node) &&
    !sameSpan(parent.label, node) &&
    !sameSpan(parent.propertyName, node)
  );
}

interface ScopeFields {
  statements?: readonly Ast.Statement[];
  parameters?: readonly Ast.ParameterDeclaration[];
  typeParameters?: readonly Ast.TypeParameterDeclaration[];
}

/** Names a node declares for the code inside it: its parameters, type parameters and block-level declarations. */
/** `var` names a function body declares anywhere inside it, outside nested functions. */
function varNames(ast: AstModule, body: Ast.Node, into: string[]): void {
  const visit = (node: Ast.Node): void => {
    if (
      ast.isFunctionLikeDeclaration(node) ||
      ast.isClassDeclaration(node) ||
      ast.isClassExpression(node)
    )
      return;
    if (ast.isVariableDeclarationList(node) && (node.flags & ast.NodeFlags.BlockScoped) === 0) {
      for (const declaration of node.declarations) bindingNames(ast, declaration.name, into);
    }
    node.forEachChild(visit);
  };
  body.forEachChild(visit);
}

function scopeOf(ast: AstModule, node: Ast.Node): Set<string> {
  const names: string[] = [];
  const { statements: own, parameters, typeParameters } = node as Ast.Node & ScopeFields;
  const statements = ast.isCaseBlock(node)
    ? node.clauses.flatMap((clause) => [...clause.statements])
    : own;
  if (ast.isFunctionLikeDeclaration(node) && node.body) varNames(ast, node.body, names);
  for (const statement of statements ?? []) {
    if (ast.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        bindingNames(ast, declaration.name, names);
      }
    } else if (
      (ast.isFunctionDeclaration(statement) ||
        ast.isClassDeclaration(statement) ||
        ast.isEnumDeclaration(statement) ||
        ast.isInterfaceDeclaration(statement) ||
        ast.isTypeAliasDeclaration(statement)) &&
      statement.name !== undefined &&
      ast.isIdentifier(statement.name)
    ) {
      names.push(statement.name.text);
    }
  }
  for (const parameter of parameters ?? []) bindingNames(ast, parameter.name, names);
  for (const typeParameter of typeParameters ?? []) names.push(typeParameter.name.text);
  if ((ast.isFunctionExpression(node) || ast.isClassExpression(node)) && node.name) {
    names.push(node.name.text);
  }
  if (ast.isMappedTypeNode(node)) names.push(node.typeParameter.name.text);
  if (ast.isCatchClause(node) && node.variableDeclaration) {
    bindingNames(ast, node.variableDeclaration.name, names);
  }
  if (
    (ast.isForStatement(node) || ast.isForInStatement(node) || ast.isForOfStatement(node)) &&
    node.initializer !== undefined &&
    ast.isVariableDeclarationList(node.initializer)
  ) {
    for (const declaration of node.initializer.declarations) {
      bindingNames(ast, declaration.name, names);
    }
  }
  return new Set(names);
}

/** The `infer` type parameters a conditional type's `extends` clause declares, nested conditionals aside. */
function inferredNames(ast: AstModule, extendsType: Ast.Node): Set<string> {
  const names = new Set<string>();
  const collect = (child: Ast.Node): void => {
    if (ast.isInferTypeNode(child)) names.add(child.typeParameter.name.text);
    if (!ast.isConditionalTypeNode(child)) child.forEachChild(collect);
  };
  collect(extendsType);
  return names;
}

/** Names the given code reads from the enclosing module, following lexical scopes. */
function freeNames(ast: AstModule, roots: Ast.Node[]): Set<string> {
  const referenced = new Set<string>();
  const visit = (node: Ast.Node, scopes: Set<string>[]): void => {
    if (ast.isIdentifier(node)) {
      if (isReference(ast, node) && !scopes.some((scope) => scope.has(node.text))) {
        referenced.add(node.text);
      }
      return;
    }
    if (ast.isConditionalTypeNode(node)) {
      const inferred = [...scopes, inferredNames(ast, node.extendsType)];
      visit(node.checkType, scopes);
      visit(node.extendsType, inferred);
      visit(node.trueType, inferred);
      visit(node.falseType, scopes);
      return;
    }
    if (ast.isImportTypeNode(node)) {
      visit(node.argument, scopes);
      node.typeArguments?.forEach((typeArgument) => visit(typeArgument, scopes));
      return;
    }
    const own = scopeOf(ast, node);
    const inner = own.size > 0 ? [...scopes, own] : scopes;
    node.forEachChild((child) => visit(child, inner));
  };
  for (const root of roots) visit(root, []);
  return referenced;
}

function unwrap(ast: AstModule, node: Ast.Expression): Ast.Expression {
  let current = node;
  while (
    ast.isParenthesizedExpression(current) ||
    ast.isAsExpression(current) ||
    ast.isSatisfiesExpression(current) ||
    ast.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

/**
 * Whether a property the mapper cannot read may still set `name`: one with a
 * computed key, or a method or accessor named `name`.
 */
function mayDefine(ast: AstModule, property: Ast.ObjectLiteralElementLike, name: string): boolean {
  const key = (property as { name?: Ast.Node }).name;
  if (!key) return false;
  if (ast.isComputedPropertyName(key)) return true;
  return (ast.isIdentifier(key) || ast.isStringLiteral(key)) && key.text === name;
}

/**
 * What an options object says about one option: its value, nothing at all, or
 * something the mapper cannot tell (a later spread or computed key may set it,
 * or the object itself is not in the entry).
 */
type OptionRead =
  | { state: "found"; expression: Ast.Expression }
  | { state: "absent" }
  | { state: "unknown" };

const ABSENT: OptionRead = { state: "absent" };
const UNKNOWN: OptionRead = { state: "unknown" };

function optionOf(
  reader: EntryReader,
  options: Ast.Expression,
  name: string,
  followed = new Set<string>(),
): OptionRead {
  const { ast } = reader;
  const node = unwrap(ast, options);
  if (ast.isIdentifier(node)) {
    if (followed.has(node.text)) return UNKNOWN;
    followed.add(node.text);
    const initializer = reader.declarations.get(node.text)?.at(-1)?.initializer;
    return initializer ? optionOf(reader, initializer, name, followed) : UNKNOWN;
  }
  if (!ast.isObjectLiteralExpression(node)) return UNKNOWN;
  let read: OptionRead = ABSENT;
  for (const property of node.properties) {
    if (ast.isSpreadAssignment(property)) {
      read = UNKNOWN;
    } else if (
      ast.isShorthandPropertyAssignment(property) &&
      ast.isIdentifier(property.name) &&
      property.name.text === name
    ) {
      read = { state: "found", expression: property.name };
    } else if (
      ast.isPropertyAssignment(property) &&
      (ast.isIdentifier(property.name) || ast.isStringLiteral(property.name)) &&
      property.name.text === name
    ) {
      read = { state: "found", expression: property.initializer };
    } else if (mayDefine(ast, property, name)) {
      read = UNKNOWN;
    }
  }
  return read;
}

interface FoundGlobalArgs {
  expression: Ast.Expression | undefined;
  deps: Ast.Expression | undefined;
  /** The scopes of the functions and blocks around the call, outermost first */
  scopes: Set<string>[];
}

interface Search {
  /** The first `runMain` call that sets `globalArgs` or `deps` the mapper can read */
  found: FoundGlobalArgs | undefined;
  calledRunMain: boolean;
  /** A `runMain` call whose options may set `globalArgs` or `deps` in a way the mapper cannot read */
  unreadable: boolean;
}

function searchRunMain(reader: EntryReader): Search {
  const { ast } = reader;
  const names = new Set<string>();
  const namespaces = new Set<string>();
  for (const binding of reader.imports.values()) {
    if (binding.typeOnly) continue;
    if (binding.imported === RUN_MAIN) names.add(binding.local);
    if (binding.imported === "*") namespaces.add(binding.local);
  }
  const search: Search = { found: undefined, calledRunMain: false, unreadable: false };
  const visit = (node: Ast.Node, scopes: Set<string>[]): void => {
    if (search.found) return;
    if (ast.isCallExpression(node)) {
      const callee = node.expression;
      const isRunMain =
        (ast.isIdentifier(callee) && names.has(callee.text)) ||
        (ast.isPropertyAccessExpression(callee) &&
          ast.isIdentifier(callee.expression) &&
          namespaces.has(callee.expression.text) &&
          callee.name.text === RUN_MAIN);
      if (isRunMain) {
        search.calledRunMain = true;
        const options = node.arguments[1] && unwrap(ast, node.arguments[1]);
        const alias = options && ast.isIdentifier(options) ? options.text : undefined;
        const shadowed = alias !== undefined && scopes.some((scope) => scope.has(alias));
        const isGlobalUndefined =
          alias === UNDEFINED &&
          !reader.declarations.has(UNDEFINED) &&
          !reader.imports.has(UNDEFINED) &&
          !scopes.some((scope) => scope.has(UNDEFINED));
        const spreadsArguments = node.arguments.slice(0, 2).some((arg) => ast.isSpreadElement(arg));
        const read = (name: string): OptionRead =>
          spreadsArguments
            ? UNKNOWN
            : !options || isGlobalUndefined
              ? ABSENT
              : shadowed
                ? UNKNOWN
                : optionOf(reader, options, name);
        const globalArgs = read(GLOBAL_ARGS);
        const deps = read(DEPS);
        const hidden = globalArgs.state === "unknown" || deps.state === "unknown";
        if (!hidden && (globalArgs.state === "found" || deps.state === "found")) {
          search.found = {
            expression: globalArgs.state === "found" ? globalArgs.expression : undefined,
            deps: deps.state === "found" ? deps.expression : undefined,
            scopes: alias === undefined ? scopes : [],
          };
          return;
        }
        if (hidden) search.unreadable = true;
      }
    }
    const own = scopeOf(ast, node);
    const inner = own.size > 0 ? [...scopes, own] : scopes;
    node.forEachChild((child) => visit(child, inner));
  };
  reader.sourceFile.forEachChild((child) => visit(child, []));
  return search;
}

/** What an entry module says about the types the mapper derives from its `runMain` call */
export type EntryReading =
  | { kind: "found"; reference: GlobalArgsReference }
  /** `runMain` is called, but sets neither `globalArgs` nor `deps`: nothing to derive */
  | { kind: "empty" }
  /** `runMain` is called with options that may set `globalArgs` or `deps` in a way the mapper cannot read */
  | { kind: "unreadable" }
  | { kind: "no-run-main" };

/**
 * Find the `globalArgs` and `deps` values of the first `runMain(command, options)`
 * call in an entry module that sets one the mapper can read, with the top-level
 * imports and declarations they reference, followed transitively through those declarations.
 * @param ast - The `typescript/ast` (or `tsrs/ast`) module the source file was parsed with
 * @param sourceFile - The parsed entry module
 */
export function readEntryModule(ast: AstModule, sourceFile: Ast.SourceFile): EntryReading {
  const reader = new EntryReader(ast, sourceFile);
  const { found, calledRunMain, unreadable } = searchRunMain(reader);
  if (!found) {
    if (unreadable) return { kind: "unreadable" };
    return { kind: calledRunMain ? "empty" : "no-run-main" };
  }
  const { expression, deps, scopes } = found;
  const roots = [expression, deps].filter((root): root is Ast.Expression => root !== undefined);

  const imports = new Set<string>();
  const declarations = new Set<TopLevelDeclaration>();
  const visited = new Set<string>();
  const used = [...freeNames(ast, roots)];
  const unresolved = used.filter((name) => scopes.some((scope) => scope.has(name))).sort();
  const pending = used.filter((name) => !unresolved.includes(name));
  while (pending.length > 0) {
    const name = pending.pop()!;
    if (visited.has(name)) continue;
    visited.add(name);
    if (reader.imports.has(name)) {
      imports.add(name);
      continue;
    }
    for (const declaration of reader.declarations.get(name) ?? []) {
      if (declarations.has(declaration)) continue;
      declarations.add(declaration);
      pending.push(...freeNames(ast, declaration.references));
    }
  }
  return {
    kind: "found",
    reference: {
      expression: expression && reader.code(expression),
      deps: deps && reader.code(deps),
      imports: [...reader.imports.values()].filter((binding) => imports.has(binding.local)),
      declarations: [...declarations].sort((a, b) => a.start - b.start).map(({ code }) => code),
      unresolved,
    },
  };
}

/**
 * Find the `globalArgs` and `deps` values of the first `runMain(command, options)` call
 * of an entry module (see {@link readEntryModule}).
 * @returns undefined when the entry passes neither to `runMain` in a way that can be read
 */
export function readGlobalArgs(
  ast: AstModule,
  sourceFile: Ast.SourceFile,
): GlobalArgsReference | undefined {
  const reading = readEntryModule(ast, sourceFile);
  return reading.kind === "found" ? reading.reference : undefined;
}
