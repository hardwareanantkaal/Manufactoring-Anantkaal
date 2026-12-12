export const CHIPS = [
  { id: "esp32", label: "ESP32" },
  { id: "esp8266", label: "ESP8266" },
  { id: "esp32s3", label: "ESP32-S3" },
  { id: "esp32c3", label: "ESP32-C3" },
  { id: "esp32s2", label: "ESP32-S2" },
  { id: "esp32c6", label: "ESP32-C6" },
  { id: "esp32h2", label: "ESP32-H2" },
  { id: "stm32", label: "STM32 (coming soon)" },
] as const;

export function chipLabel(id: string) {
  return CHIPS.find((c) => c.id === id)?.label.replace(" (coming soon)", "") ?? id;
}

/** Guess the flash offset from the file name, the same way Arduino IDE / esptool lays files out. */
export function guessOffset(filename: string, chip: string): number {
  const f = filename.toLowerCase();
  if (f.includes("merged") || chip === "esp8266") return 0;
  if (f.includes("bootloader")) return chip === "esp32" || chip === "esp32s2" ? 0x1000 : 0x0;
  if (f.includes("partition")) return 0x8000;
  if (f.includes("boot_app0")) return 0xe000;
  return 0x10000;
}

/** esptool-js chip names → our ids */
export function chipIdFromName(name: string) {
  const n = name.toUpperCase().replace(/\s/g, "");
  if (n.startsWith("ESP8266")) return "esp8266";
  if (n.startsWith("ESP32-S3")) return "esp32s3";
  if (n.startsWith("ESP32-S2")) return "esp32s2";
  if (n.startsWith("ESP32-C3")) return "esp32c3";
  if (n.startsWith("ESP32-C6")) return "esp32c6";
  if (n.startsWith("ESP32-H2")) return "esp32h2";
  if (n.startsWith("ESP32")) return "esp32";
  return n.toLowerCase();
}
