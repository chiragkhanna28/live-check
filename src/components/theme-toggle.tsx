"use client";

import { mdiWeatherNight, mdiWhiteBalanceSunny } from "@mdi/js";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/lib/icon";
import { THEME_KEY } from "@/lib/theme";

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const isDark = () => document.documentElement.classList.contains("dark");

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  function toggle() {
    document.documentElement.classList.toggle("dark", !dark);
    try {
      localStorage.setItem(THEME_KEY, dark ? "light" : "dark");
    } catch {
      // Browsers can refuse storage inside an iframe: the choice then lasts until the app is closed.
    }
    listeners.forEach((l) => l());
  }
  const label = dark ? "Use light theme" : "Use dark theme";
  return (
    <Button type="button" variant="ghost" size="icon-sm" colorScheme="neutral" aria-label={label} title={label} onClick={toggle}>
      <Icon path={dark ? mdiWhiteBalanceSunny : mdiWeatherNight} className="size-5" aria-hidden />
    </Button>
  );
}
