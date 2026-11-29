import { router } from "expo-router";
import { Button, Screen, Title, Label } from "../src/components/ui";
export default function NotFound() {
  return (
    <Screen>
      <Title>Let’s find your way back.</Title>
      <Label>This page is no longer available.</Label>
      <Button label="Back to today" onPress={() => router.replace("/")} />
    </Screen>
  );
}
