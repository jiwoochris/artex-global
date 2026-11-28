"use client";

import * as React from "react";

import { getLocalStorageValue, setLocalStorageValue } from "@/lib/local-storage.client";

// Browser-only on/off preferences for the task and finding lists, like the chat send key:
// kept in localStorage, not synced to the account. Each one notifies the current tab
// itself, because localStorage "storage" events only reach other tabs.
function createBooleanPreference(key: string, fallback: boolean) {
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    window.addEventListener("storage", listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", listener);
    };
  };
  const getSnapshot = () => {
    const raw = getLocalStorageValue(key);
    if (raw === "1") return true;
    if (raw === "0") return false;
    return fallback;
  };
  return {
    use: () => React.useSyncExternalStore(subscribe, getSnapshot, () => fallback),
    set: (enabled: boolean) => {
      setLocalStorageValue(key, enabled ? "1" : "0");
      for (const listener of listeners) listener();
    },
  };
}

// Infinite scroll (more rows appear as you scroll down) instead of numbered pages, for the
// tasks and findings lists. The key keeps its original name so existing choices survive.
const infiniteScroll = createBooleanPreference("artex_tasks_infinite_scroll", true);
export const useListInfiniteScroll = infiniteScroll.use;
export const setListInfiniteScroll = infiniteScroll.set;

// While tasks are selected, show the selected ones at the top of the task list.
const selectedFirst = createBooleanPreference("artex_tasks_selected_first", true);
export const useSelectedFirst = selectedFirst.use;
export const setSelectedFirst = selectedFirst.set;
