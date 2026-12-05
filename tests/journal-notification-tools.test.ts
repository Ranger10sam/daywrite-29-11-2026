import { beforeEach, expect, it, vi } from "vitest";
import {
  enableJournalNotifications,
  notificationAccess,
} from "../src/journal/notificationTools";
const mock = vi.hoisted(() => ({
  permissions: vi.fn(),
  channel: vi.fn(),
  request: vi.fn(),
  settings: vi.fn(),
  setChannel: vi.fn(),
  requestPermissions: vi.fn(),
}));
vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  Linking: { openSettings: mock.settings },
}));
vi.mock("../src/services/notifications", () => ({
  notificationService: { requestPermission: mock.request },
}));
vi.mock("expo-notifications", () => ({
  getPermissionsAsync: mock.permissions,
  getNotificationChannelAsync: mock.channel,
  AndroidImportance: { NONE: 0, DEFAULT: 3 },
  setNotificationChannelAsync: mock.setChannel,
  requestPermissionsAsync: mock.requestPermissions,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mock.permissions.mockResolvedValue({ granted: true, canAskAgain: true });
  mock.channel.mockResolvedValue({ importance: 3 });
  mock.request.mockResolvedValue(true);
  mock.requestPermissions.mockResolvedValue({ granted: true });
});
it("uses the system channel sound without treating default as a custom filename", async () => {
  const { notificationService } = await vi.importActual<
    typeof import("../src/services/notifications")
  >("../src/services/notifications");
  expect(await notificationService.requestPermission()).toBe(true);
  expect(mock.setChannel).toHaveBeenCalledWith(
    "daywrite-gentle",
    expect.objectContaining({ name: "Gentle reminders", importance: 3 }),
  );
  expect(mock.setChannel.mock.calls[0]?.[1]).not.toHaveProperty("sound");
  expect(mock.requestPermissions).toHaveBeenCalledOnce();
});
it("detects a blocked reminder channel even with app permission", async () => {
  mock.channel.mockResolvedValue({ importance: 0 });
  expect((await notificationAccess()).enabled).toBe(false);
  await enableJournalNotifications();
  expect(mock.settings).toHaveBeenCalledOnce();
  expect(mock.request).not.toHaveBeenCalled();
});
it("requests permission when allowed and opens settings after permanent denial", async () => {
  mock.permissions.mockResolvedValue({ granted: false, canAskAgain: true });
  await enableJournalNotifications();
  expect(mock.request).toHaveBeenCalledOnce();
  mock.permissions.mockResolvedValue({ granted: false, canAskAgain: false });
  await enableJournalNotifications();
  expect(mock.settings).toHaveBeenCalledOnce();
});
