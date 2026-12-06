// Copy a number synchronously before the police page opens: the async clipboard API alone reported
// success, but the number wasn't there to paste once the new tab took focus, and Safari may block a
// tab opened after an await. So copy through a hidden text box first, and use the clipboard API only
// when that fails:
//   const copied = copySync(text) || (await copyAsync(text));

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
