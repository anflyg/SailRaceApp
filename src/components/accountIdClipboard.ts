type ClipboardWriter = Pick<Clipboard, 'writeText'>

function availableClipboard(): ClipboardWriter | null {
  return typeof navigator !== 'undefined' && navigator.clipboard ? navigator.clipboard : null
}

export async function copyAccountIdToClipboard(id: string, clipboard: ClipboardWriter | null = availableClipboard()): Promise<boolean> {
  if (!clipboard?.writeText) return false
  try {
    await clipboard.writeText(id)
    return true
  } catch {
    return false
  }
}
