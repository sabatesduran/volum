/**
 * Android Back and Escape follow the same path as the visible close buttons.
 * Sheets render after the screen they cover, with nested sheets last.
 */
export function installMobileBack() {
  const back = (event: Event) => {
    if (event.defaultPrevented) return;
    const actions = document.querySelectorAll<HTMLButtonElement>("button[data-mobile-back]");
    const button = actions[actions.length - 1]
      ?? document.querySelector<HTMLButtonElement>("#nav-library:not([aria-current])");
    if (!button) return;
    // A disabled close button blocks dismissal during a save, including via Back.
    event.preventDefault();
    button.click();
  };
  window.addEventListener("volum:back", back);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.repeat && !event.isComposing) back(event);
  });
}
