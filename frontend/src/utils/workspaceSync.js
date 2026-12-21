import { useEffect, useRef } from "react";
import { API_ORIGIN } from "./apiOrigin";
import { clearSession, staffTokenKey } from "./session";

const eventKey = "campuscore:workspace-change";
const rotationKey = "campuscore:password-change";
const groups = [
  ["academics", /^\/api\/(?:divisions|admin\/(?:student|teacher|course(?!-tracker)|subject|department|assign-subject|toggle))/],
  ["calendar", /^\/api\/(?:campus-notices|admin\/(?:calendar-event|announcements))/],
  ["coursework", /^\/api\/(?:teacher\/(?:assignments|materials|upload-material|quizzes(?!\/import-questions)|course-trackers)|student\/(?:assignments|quizzes)|admin\/course-trackers)/],
  ["attendance", /^\/api\/(?:attendance-reports|teacher\/attendance|admin\/attendance)/],
  ["helpdesk", /^\/api\/(?:helpdesk-staff\/requests|student\/service-requests|admin\/(?:service-requests|service-staff))/],
  ["fees", /^\/api\/fees\//],
  ["results", /^\/api\/results\//],
  ["timetable", /^\/api\/timetable\//],
  ["counseling", /^\/api\/counseling\//],
  ["notifications", /^\/api\/(?:helpdesk-staff\/)?notifications\//],
  ["studyPlan", /^\/api\/study-planner\/(?:progress|generate|replan)/],
];

function requestPath(config) {
  const url = new URL(config?.url || "", window.location.origin);
  const origin = new URL(API_ORIGIN || window.location.origin, window.location.origin).origin;
  return url.origin === origin ? url.pathname : "";
}

export function installWorkspaceSync(client) {
  const request = client.interceptors.request.use((config) => {
    const path = requestPath(config);
    if (path === "/api/auth/change-password" ||
        (path === "/api/auth/update-profile" && config.data?.newPassword)) {
      config.campuscoreRotation = String(Date.now() + 30000);
      localStorage.setItem(rotationKey, config.campuscoreRotation);
    }
    return config;
  });

  const finishRotation = (config) => {
    if (config?.campuscoreRotation && localStorage.getItem(rotationKey) === config.campuscoreRotation) {
      localStorage.removeItem(rotationKey);
    }
  };

  const response = client.interceptors.response.use((result) => {
    finishRotation(result.config);
    const method = result.config.method?.toLowerCase();
    if (["post", "put", "patch", "delete"].includes(method)) {
      const group = groups.find(([, pattern]) => pattern.test(requestPath(result.config)))?.[0];
      if (group) localStorage.setItem(eventKey, JSON.stringify({ group, id: Math.random() }));
    }
    return result;
  }, (error) => {
    finishRotation(error.config);
    const path = requestPath(error.config);
    const authorization = error.config?.headers?.get?.("Authorization");
    if ((path.startsWith("/api/") || path.startsWith("/uploads/")) &&
        error.response?.status === 401 && authorization?.startsWith("Bearer ")) {
      const token = authorization.slice(7);
      // Staff media requests use the staff token even though they share /uploads.
      if (localStorage.getItem(staffTokenKey) === token) clearSession(staffTokenKey, token);
      else if (Number(localStorage.getItem(rotationKey)) <= Date.now()) clearSession("token", token);
    }
    return Promise.reject(error);
  });
  return () => {
    client.interceptors.request.eject(request);
    client.interceptors.response.eject(response);
  };
}

export function useWorkspaceRefresh(refreshers) {
  const latest = useRef(refreshers);
  latest.current = refreshers;
  useEffect(() => {
    const pending = new Set();
    let timer;
    const onChange = (event) => {
      if (event.storageArea !== localStorage || event.key !== eventKey || !event.newValue) return;
      try {
        const { group } = JSON.parse(event.newValue);
        if (typeof latest.current[group] !== "function") return;
        pending.add(group);
        clearTimeout(timer);
        timer = setTimeout(() => {
          const callbacks = new Set([...pending].map((key) => latest.current[key]));
          pending.clear();
          callbacks.forEach((callback) => callback?.());
        }, 120);
      } catch {
        // Ignore malformed local events.
      }
    };
    window.addEventListener("storage", onChange);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("storage", onChange);
    };
  }, []);
}
