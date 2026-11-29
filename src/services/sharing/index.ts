import { Platform, Share } from "react-native";
import {
  achievementSchema,
  achievementShareText,
  type AchievementCard,
} from "./schema";
export {
  achievementSchema,
  achievementShareText,
  type AchievementCard,
} from "./schema";
export async function renderAchievementCard(
  input: AchievementCard,
): Promise<string | null> {
  const card = achievementSchema.parse(input);
  if (Platform.OS !== "android") return null;
  const { default: native } = await import("../../../modules/daywrite-widgets");
  if (!native)
    throw new Error("Image sharing requires the Android development build.");
  return native.renderAchievement(JSON.stringify(card));
}
export async function shareAchievementCard(
  input: AchievementCard,
  previewedImageUri?: string | null,
): Promise<void> {
  const card = achievementSchema.parse(input);
  if (Platform.OS === "android") {
    const uri = previewedImageUri || (await renderAchievementCard(card));
    if (!uri) throw new Error("The achievement image could not be created.");
    const Sharing = await import("expo-sharing");
    if (!(await Sharing.isAvailableAsync()))
      throw new Error("Native sharing is unavailable on this device.");
    await Sharing.shareAsync(uri, {
      mimeType: "image/png",
      dialogTitle: "Share your achievement",
    });
  } else {
    await Share.share({
      title: "One day closer",
      message: achievementShareText(card),
    });
  }
}
