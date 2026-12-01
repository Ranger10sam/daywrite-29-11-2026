import {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { draftStorage } from "../services/drafts";

/** Drafts share native encrypted storage; they are never uploaded or granted authority. */
export function usePersistentDraft<T>(
  key: string,
  initial: T,
  validate: (value: unknown) => value is T,
): [T, Dispatch<SetStateAction<T>>, () => Promise<void>, string] {
  const [value, setValue] = useState(initial);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const first = useRef(initial);
  const validator = useRef(validate);
  const generation = useRef(0);
  const serial = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    first.current = initial;
    validator.current = validate;
  }, [initial, validate]);
  useEffect(() => {
    let live = true;
    void draftStorage
      .getItem(key)
      .then((raw) => {
        if (!live) return;
        let restored = first.current;
        if (raw && live) {
          try {
            const parsed: unknown = JSON.parse(raw);
            if (validator.current(parsed)) restored = parsed;
          } catch {
            /* Preserve saved records separately from a malformed draft. */
          }
        }
        setValue(restored);
        setLoadedKey(key);
      })
      .catch(() => {
        if (live)
          setError(
            "Your saved entries are safe, but this unfinished draft could not be loaded.",
          );
        if (live) setLoadedKey(key);
      });
    return () => {
      live = false;
    };
  }, [key]);
  useEffect(() => {
    if (loadedKey !== key) return;
    const ownGeneration = generation.current;
    serial.current = serial.current
      .catch(() => {})
      .then(() =>
        ownGeneration === generation.current
          ? draftStorage.setItem(key, JSON.stringify(value))
          : undefined,
      )
      .catch(() =>
        setError(
          "Your latest draft could not be saved. Apply your changes or keep this screen open and retry.",
        ),
      );
  }, [key, loadedKey, value]);
  const clear = useCallback(async () => {
    generation.current++;
    await serial.current.catch(() => {});
    await draftStorage.removeItem(key);
  }, [key]);
  return [value, setValue, clear, error];
}
