import { Image, Platform } from "react-native";
import { Asset } from "expo-asset";
import { moods } from "./model";

export const moodImages: Record<
  (typeof moods)[number],
  { still: number; animated: number }
> = {
  joyful: {
    still: require("../../assets/fluent-moods/joyful_still.png"),
    animated: require("../../assets/fluent-moods/joyful.gif"),
  },
  calm: {
    still: require("../../assets/fluent-moods/calm_still.png"),
    animated: require("../../assets/fluent-moods/calm.gif"),
  },
  neutral: {
    still: require("../../assets/fluent-moods/neutral_still.png"),
    animated: require("../../assets/fluent-moods/neutral.gif"),
  },
  tense: {
    still: require("../../assets/fluent-moods/tense_still.png"),
    animated: require("../../assets/fluent-moods/tense.gif"),
  },
  low: {
    still: require("../../assets/fluent-moods/low_still.png"),
    animated: require("../../assets/fluent-moods/low.gif"),
  },
};

const pending = new Map<string, Promise<void>>();
const cached = new Map<number, string>();
const listeners = new Set<() => void>();

export function subscribeToMoodAssets(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function cachedMoodAsset(source: number) {
  return cached.get(source);
}

export async function prefetchMoodImages(animated: boolean) {
  const sources = moods.flatMap((mood) =>
    animated
      ? [moodImages[mood].still, moodImages[mood].animated]
      : [moodImages[mood].still],
  );
  await Promise.all(
    sources.map(async (source) => {
      const uri = Asset.fromModule(source).uri;
      if (!uri || (Platform.OS !== "web" && !/^https?:/i.test(uri))) return;
      if (!pending.has(uri)) {
        const request = (
          Platform.OS === "web"
            ? fetch(uri).then(async (response) => {
                if (!response.ok)
                  throw new Error(
                    `Image prefetch failed (HTTP ${response.status})`,
                  );
                cached.set(source, URL.createObjectURL(await response.blob()));
                listeners.forEach((listener) => listener());
              })
            : Image.prefetch(uri).then((result) => {
                if (result === false) throw new Error("Image prefetch failed");
              })
        ).catch((error: unknown) => {
          pending.delete(uri);
          throw error;
        });
        pending.set(uri, request);
      }
      await pending.get(uri);
    }),
  );
}
