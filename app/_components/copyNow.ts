// Copying a number before the police page opens in a new tab. The async clipboard API alone wasn't
// enough: it reported success, but the number wasn't there to paste once the new tab took focus
// (3 Dec), and Safari may block a tab opened after an await. So callers copy synchronously first,
// through a hidden text box (the old execCommand way, still in every browser), and use the
// clipboard API only when that fails:
//   const copied = copySync(text) || (await copyAsync(text));
// When the sync copy works there's no await, so the tab still opens straight from the tap.

export function copySync(text: string): boolean {
  const box = document.createElement("textarea");
  box.value = text;
  // readonly: no keyboard pops up on phones. 16px: iPhone doesn't zoom in. Fixed and invisible:
  // the page doesn't jump.
  box.setAttribute("readonly", "");
  box.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px;";
  document.body.appendChild(box);
  box.select();
  box.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  box.remove();
  return copied;
}

export async function copyAsync(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
