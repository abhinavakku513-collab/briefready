// Getting text out of the page: clipboard and file download. Nothing is sent anywhere.

/** navigator.clipboard is missing on plain http (except localhost), so fall back to execCommand('copy'). */
function copyWithTextarea(text) {
  const previous = document.activeElement;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  Object.assign(area.style, { position: 'fixed', top: '0', left: '0', opacity: '0' });
  document.body.appendChild(area);
  try {
    area.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
    previous?.focus?.({ preventScroll: true });
  }
}

/** @returns {Promise<boolean>} whether the text reached the clipboard */
export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Blocked by a permission or policy: try the older way.
    }
  }
  return copyWithTextarea(text);
}

/** brief-YYYY-MM-DD.md in the user's own time zone (toISOString would give the UTC date). */
export function briefFilename(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `brief-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.md`;
}

export function downloadMarkdown(filename, markdown) {
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser time to start the download before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
