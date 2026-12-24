export function detectDevice(
  vkPlatform: string | null,
  browser: Pick<Navigator, "userAgent" | "platform" | "maxTouchPoints"> & {
    userAgentData?: { mobile: boolean };
  },
): "mobile" | "desktop" {
  const platform = vkPlatform?.toLowerCase() ?? "";
  if (/^(?:mobile|android|iphone|ipad|ios)(?:_|$)/.test(platform))
    return "mobile";
  // iPadOS can identify itself as macOS in desktop browsing mode.
  if (browser.platform === "MacIntel" && browser.maxTouchPoints > 1)
    return "mobile";
  if (
    browser.userAgentData?.mobile ||
    /Android|iPhone|iPad|iPod|Mobile|Tablet|Silk\//i.test(browser.userAgent)
  )
    return "mobile";
  return "desktop";
}
