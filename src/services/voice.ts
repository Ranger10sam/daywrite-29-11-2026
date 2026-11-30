import { PermissionsAndroid, Platform } from "react-native";
import native from "../../modules/daywrite-widgets";
export async function startVoice(): Promise<string> {
  if (Platform.OS !== "android" || !native?.startVoice)
    throw new Error(
      "Voice capture requires the updated Android development build. You can keep typing here.",
    );
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
  );
  if (result !== PermissionsAndroid.RESULTS.GRANTED)
    throw new Error(
      "Microphone access was not granted. Your text draft is safe; type instead or enable the permission in Android settings.",
    );
  return native.startVoice();
}
export async function stopVoice() {
  await native?.stopVoice?.();
}
export async function cancelVoice() {
  await native?.cancelVoice?.();
}
