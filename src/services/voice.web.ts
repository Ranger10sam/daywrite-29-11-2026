export async function startVoice(): Promise<string> {
  throw new Error(
    "In-app voice capture is available in the Android development build. Use your keyboard’s dictation or type here; your draft is preserved.",
  );
}
export async function stopVoice() {}
export async function cancelVoice() {}
