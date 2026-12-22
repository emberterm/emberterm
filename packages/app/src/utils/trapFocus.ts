const TABBABLE = "a[href], button, input, select, textarea, [tabindex]";

const tabbable = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest("[hidden]"));

/**
 * Svelte action: keeps keyboard focus, Tab and Escape in the modal dialog inside `node`, or in the
 * last one when a question is open on top of it. Not `<dialog>.showModal()`: that paints above everything
 * else, so it would cover the toasts that say why a setting was not saved.
 */
export function trapFocus(node: HTMLElement, onRelease: () => void) {
  let last: HTMLElement | undefined;
  const dialog = () => [...node.querySelectorAll<HTMLElement>('[aria-modal="true"]')].at(-1) ?? node;

  function onKeydown(e: KeyboardEvent) {
    // A focused control that is removed or disabled leaves focus on <body>, without a focus event,
    // so the dialog's own Escape handler never sees the key. Only <body> counts: the target of an
    // Escape the dialog did handle may be gone by now, and must not be handled twice.
    if (e.key === "Escape" && e.target === document.body) {
      e.preventDefault();
      dialog().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      return;
    }
    if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
    const root = dialog();
    const stops = tabbable(root);
    const from = document.activeElement;
    const [edge, target] = e.shiftKey ? [stops[0], stops.at(-1)] : [stops.at(-1), stops[0]];
    // The browser moves between the stops; only the edges, and focus outside them, are ours.
    if (from !== edge && root.contains(from) && !(e.shiftKey && from === root)) return;
    e.preventDefault();
    target?.focus();
  }

  // A terminal behind takes focus when its tab becomes active, for example when a shell exits.
  function onFocusin(e: FocusEvent) {
    const root = dialog();
    if (root.contains(e.target as Node)) last = e.target as HTMLElement;
    else (last && root.contains(last) ? last : tabbable(root)[0])?.focus();
  }

  document.addEventListener("keydown", onKeydown);
  document.addEventListener("focusin", onFocusin);
  return {
    destroy() {
      document.removeEventListener("keydown", onKeydown);
      document.removeEventListener("focusin", onFocusin);
      onRelease();
    },
  };
}
