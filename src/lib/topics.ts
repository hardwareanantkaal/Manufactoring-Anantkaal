/** MQTT topic patterns use {device} as a placeholder for the device id, plus normal + and # wildcards. */
export function topicToSubscription(pattern: string) {
  return pattern.replace(/\{device\}/g, "+");
}

export function topicMatcher(pattern: string) {
  let hasDevice = false;
  const re = pattern
    .split("/")
    .map((part) => {
      if (part === "{device}") {
        hasDevice = true;
        return "(?<device>[^/]+)";
      }
      if (part === "+") return "[^/]+";
      if (part === "#") return ".*";
      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  const regex = new RegExp(`^${re}$`);
  return (topic: string): { match: boolean; deviceId?: string } => {
    const m = regex.exec(topic);
    if (!m) return { match: false };
    return { match: true, deviceId: hasDevice ? m.groups?.device : undefined };
  };
}
