// Asks the device to keep its screen on. The browser drops this whenever the page is hidden.
export async function keepScreenOn(): Promise<void> {
  if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return;
  try {
    await navigator.wakeLock.request("screen");
  } catch {
    // The device refuses when its battery is low.
  }
}
