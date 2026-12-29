import { byId } from "./dom.ts";

// Chrome's own event, which TypeScript does not describe.
interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}

// Shows an install button whenever the browser allows installing the page.
export function offerInstall(): void {
  const button = byId("install");
  let offer: InstallEvent | null = null;
  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    offer = event as InstallEvent;
    button.hidden = false;
  });
  button.addEventListener("click", () => {
    button.hidden = true;
    offer?.prompt();
    offer = null;
  });
}
