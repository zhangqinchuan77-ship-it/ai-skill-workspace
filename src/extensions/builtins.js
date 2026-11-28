export const BUNDLED_EXTENSIONS = ["python", "markdown", "yaml", "json", "javascript", "shell", "skill", "html", "csv", "sql"];

export function activateBuiltin(vscode, plugin) {
  const contributes = plugin?.contributes || {};
  for (const language of contributes.languages || []) vscode.languages.registerLanguage(language);
  for (const debugger_ of contributes.debuggers || []) vscode.debug.registerDebugger(debugger_);
  for (const point of contributes.breakpoints || []) vscode.debug.registerBreakpoints(point);
  for (const command of contributes.commands || []) vscode.commands.registerCommand(command.command);
  if (contributes.terminal) vscode.terminal.register();
}
