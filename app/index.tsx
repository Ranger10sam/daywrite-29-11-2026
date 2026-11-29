import { Redirect } from "expo-router";
import { useDaywriteStore } from "../src/store/useDaywriteStore";
export default function Index() {
  const onboarded = useDaywriteStore((s) => s.data.preferences.onboarded);
  return <Redirect href={onboarded ? "/(tabs)" : "/onboarding"} />;
}
