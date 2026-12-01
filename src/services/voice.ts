import { PermissionsAndroid, Platform } from "react-native";
import native from "../../modules/daywrite-widgets";
export type VoiceUpdate = { text?: string; level?: number; remaining?: number };
export async function startVoice(
  onUpdate?: (update: VoiceUpdate) => void,
): Promise<string> {
  if (Platform.OS !== "android" || !native?.startVoice)
    throw new Error(
      "Voice capture requires the updated Android development build. You can keep typing here.",
    );
  const alreadyGranted = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
  );
  const result = alreadyGranted
    ? PermissionsAndroid.RESULTS.GRANTED
    : await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      );
  if (result !== PermissionsAndroid.RESULTS.GRANTED)
    throw new Error(
      "Microphone access was not granted. Your text draft is safe; type instead or enable the permission in Android settings.",
    );
  const subscription = native.addListener?.("voiceUpdate", (update) =>
    onUpdate?.(update),
  );
  try {
    return await native.startVoice();
  } finally {
    subscription?.remove();
  }
}
export async function stopVoice() {
  await native?.stopVoice?.();
}
export async function cancelVoice() {
  await native?.cancelVoice?.();
}
