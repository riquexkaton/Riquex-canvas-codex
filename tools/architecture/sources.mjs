import ts from 'typescript'

// Parse once per file. Declared names survive line shifts and formatting changes.
// A reference, an import or a string literal must never count as the definition.
export function sourceIndex(read) {
  const parsed = new Map()
  return file => {
    if (!parsed.has(file)) {
      parsed.set(file, ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true))
    }
    return parsed.get(file)
  }
}

export function declarationLine(source, symbol) {
  let line
  function visit(node) {
    if (line) return
    if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) ||
        ts.isVariableDeclaration(node) || ts.isMethodDeclaration(node) ||
        ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      if (node.name && ts.isIdentifier(node.name) && node.name.text === symbol) {
        line = source.getLineAndCharacterOfPosition(node.name.getStart(source)).line + 1
        return
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return line
}

export function imports(source) {
  const dependencies = []
  function visit(node) {
    const decl = ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
    const dynamic = ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      ts.isIdentifier(node.expression) && node.expression.text === 'require')
    const spec = decl ? node.moduleSpecifier : dynamic && node.arguments[0]
    if (spec && ts.isStringLiteralLike(spec)) {
      const list = node.importClause?.namedBindings?.elements ?? node.exportClause?.elements
      const typeOnly = !!(node.importClause?.isTypeOnly || node.isTypeOnly ||
        !node.importClause?.name && list?.length && list.every(item => item.isTypeOnly))
      dependencies.push({spec:spec.text, typeOnly})
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return dependencies
}

export function locate(entry, parse, exists) {
  const [file, symbol, extra] = entry.split('#')
  if (!/^(?:packages\/[\w-]+\/src|runtime)\/[\w./-]+$/.test(file) ||
      file.includes('..') || !exists(file) || !symbol || extra !== undefined) return
  const line = declarationLine(parse(file), symbol)
  if (line) return {file, symbol, line}
}

export function details(task, entries) {
  const command = 'node --test ' + task.tests.map(name => 'runtime/' + name + '.test.mjs').join(' ')
  return {...task, entries, command}
}
