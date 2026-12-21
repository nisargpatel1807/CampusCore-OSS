import { useEffect, useMemo, useSyncExternalStore } from "react";

export const staffTokenKey = "helpdeskStaffToken";
const changed = "campuscore:session";
const keys = new Set(["token", "user", staffTokenKey]);

function subscribe(listener) {
  const storageChanged = (event) => {
    if (event.storageArea === localStorage && (event.key === null || keys.has(event.key))) listener();
  };
  window.addEventListener("storage", storageChanged);
  window.addEventListener(changed, listener);
  window.addEventListener("pageshow", listener);
  return () => {
    window.removeEventListener("storage", storageChanged);
    window.removeEventListener(changed, listener);
    window.removeEventListener("pageshow", listener);
  };
}

function tokenClaims(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload));
  } catch {
    return null;
  }
}

function accountSnapshot() {
  return JSON.stringify([localStorage.getItem("token"), localStorage.getItem("user")]);
}

export function useAccountSession() {
  const snapshot = useSyncExternalStore(subscribe, accountSnapshot);
  return useMemo(() => {
    const [token, profile] = JSON.parse(snapshot);
    try {
      const user = JSON.parse(profile) || {};
      const claims = tokenClaims(token);
      // Storage events for the profile and token are independent across tabs.
      // Keep the route closed if a snapshot sees parts of two different accounts.
      if (claims?.id && (claims.id !== (user.id || user._id) || claims.role !== user.role)) {
        return { token: null, user: {} };
      }
      return { token, user };
    } catch {
      return { token, user: {} };
    }
  }, [snapshot]);
}

export function useStaffToken() {
  return useSyncExternalStore(subscribe, () => localStorage.getItem(staffTokenKey));
}

export function saveAccount(token, user, expectedToken) {
  if (expectedToken !== undefined && localStorage.getItem("token") !== expectedToken) return false;
  if (user) localStorage.setItem("user", JSON.stringify(user));
  localStorage.setItem("token", token);
  window.dispatchEvent(new Event(changed));
  return true;
}

export function saveStaffToken(token) {
  localStorage.setItem(staffTokenKey, token);
  window.dispatchEvent(new Event(changed));
}

export function clearSession(key = "token", expected = localStorage.getItem(key)) {
  if (localStorage.getItem(key) !== expected) return;
  localStorage.removeItem(key);
  if (key === "token") localStorage.removeItem("user");
  window.dispatchEvent(new Event(changed));
}

export function useSessionExpiry(token, key = "token") {
  useEffect(() => {
    if (!token) return;
    const end = tokenClaims(token)?.exp * 1000 || Infinity;
    const check = () => {
      if (end <= Date.now()) clearSession(key, token);
    };
    check();
    const timeout = Number.isFinite(end) ? setTimeout(check, Math.max(0, end - Date.now())) : null;
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [key, token]);
}
