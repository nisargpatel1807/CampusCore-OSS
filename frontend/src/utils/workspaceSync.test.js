import axios from "axios";
import { act, renderHook } from "@testing-library/react";
import { API_ORIGIN } from "./apiOrigin";
import { clearSession, saveAccount, useAccountSession, useSessionExpiry } from "./session";
import { installWorkspaceSync, useWorkspaceRefresh } from "./workspaceSync";

const teacher = { role: "teacher", id: "faculty-1" };

afterEach(() => {
  jest.useRealTimers();
  localStorage.clear();
});

test("a sibling tab reacts to shared replacement tokens and logout while preserving login preferences", () => {
  saveAccount("old-session", teacher);
  localStorage.setItem("rememberedLoginId_teacher", teacher.id);
  const { result } = renderHook(useAccountSession);
  act(() => {
    localStorage.setItem("token", "new-session");
    window.dispatchEvent(new StorageEvent("storage", { key: "token", storageArea: localStorage }));
  });
  expect(result.current).toEqual({ token: "new-session", user: teacher });
  act(() => clearSession());
  expect(result.current.token).toBeNull();
  expect(localStorage.getItem("rememberedLoginId_teacher")).toBe(teacher.id);
});

test("an unauthorized response for a replaced token preserves the current session", async () => {
  saveAccount("new-session", teacher);
  const client = axios.create({
    adapter: async (config) => {
      throw new axios.AxiosError("Unauthorized", "ERR_BAD_REQUEST", config, null, { status: 401 });
    },
  });
  const remove = installWorkspaceSync(client);
  try {
    const url = API_ORIGIN + "/api/teacher/dashboard-stats";
    await expect(client.get(url, { headers: { Authorization: "Bearer old-session" } })).rejects.toThrow("Unauthorized");
    expect(localStorage.getItem("token")).toBe("new-session");
    await expect(client.get(url, { headers: { Authorization: "Bearer new-session" } })).rejects.toThrow("Unauthorized");
    expect(localStorage.getItem("token")).toBeNull();
  } finally {
    remove();
  }
});

test("the session expires in an open tab without a reload", () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date("2026-12-21T00:00:00Z"));
  const payload = btoa(JSON.stringify({ id: teacher.id, role: teacher.role, exp: Date.now() / 1000 + 2 }));
  saveAccount(`header.${payload}.signature`, teacher);
  const { result } = renderHook(() => {
    const session = useAccountSession();
    useSessionExpiry(session.token);
    return session.token;
  });
  act(() => jest.advanceTimersByTime(1999));
  expect(result.current).toBeTruthy();
  act(() => jest.advanceTimersByTime(1));
  expect(result.current).toBeNull();
});

test("only the affected subscriber refreshes after a successful sibling mutation", async () => {
  jest.useFakeTimers();
  const client = axios.create({ adapter: async (config) => ({ config, data: {}, status: 200, headers: {} }) });
  const remove = installWorkspaceSync(client);
  const helpdesk = jest.fn();
  const results = jest.fn();
  renderHook(() => useWorkspaceRefresh({ helpdesk, results }));
  try {
    await client.get(API_ORIGIN + "/api/helpdesk-staff/requests");
    expect(localStorage.getItem("campuscore:workspace-change")).toBeNull();
    await client.put(API_ORIGIN + "/api/helpdesk-staff/requests/fixture/accept");
    const key = "campuscore:workspace-change";
    const newValue = localStorage.getItem(key);
    expect(JSON.parse(newValue).group).toBe("helpdesk");
    act(() => {
      for (let count = 0; count < 2; count += 1) {
        window.dispatchEvent(new StorageEvent("storage", { key, newValue, storageArea: localStorage }));
      }
      jest.runOnlyPendingTimers();
    });
    expect(helpdesk).toHaveBeenCalledTimes(1);
    expect(results).not.toHaveBeenCalled();
  } finally {
    remove();
  }
});
