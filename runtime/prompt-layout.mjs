// Codex reports fullscreen for both the split pane and the expanded app.
// Allow for the desktop navigation rail, but not a second chat column.
export function hasFloatingComposer(context, width, outerWidth) {
  if (context?.displayMode !== 'fullscreen' || !(width > 0 && outerWidth > 0)) return false
  const gutter = outerWidth - width
  return gutter >= -2 && gutter <= Math.min(340, outerWidth * 0.22)
}
