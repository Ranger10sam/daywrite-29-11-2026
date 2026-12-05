import { Linking } from "react-native";
import { Button, Card, Label, Screen } from "../../src/components/ui";
export default function Licenses() {
  return (
    <Screen back title="Made with open source">
      <Card>
        <Label style={{ fontFamily: "Nunito_800ExtraBold" }}>
          Nunito and Fredoka
        </Label>
        <Label>
          Fonts licensed under the SIL Open Font License 1.1. Copyright and
          complete license notices are distributed with the source in
          assets/licenses.
        </Label>
        <Button
          label="SIL Open Font License"
          variant="ghost"
          onPress={() =>
            Linking.openURL(
              "https://openfontlicense.org/open-font-license-official-text/",
            )
          }
        />
      </Card>
      <Card style={{ marginTop: 12 }}>
        <Label>
          Tab icon motion adapted from Lucide Animated (MIT). Icon artwork from
          Lucide (ISC).
        </Label>
        <Button
          label="Lucide Animated on GitHub"
          variant="ghost"
          onPress={() => Linking.openURL("https://github.com/pqoqubbw/icons")}
        />
      </Card>
      <Card style={{ marginTop: 12 }}>
        <Label>
          React, React Native, Expo, Expo Router, Zustand, Zod, Supabase,
          Reanimated, React Native SVG, Google Play Billing, PostHog and Noble
          provide the foundations. Their package licenses are retained in
          distributed dependencies. The DayWrite brand icon is original vector
          artwork.
        </Label>
        <Button
          label="Dependency license notices"
          variant="ghost"
          onPress={() =>
            Linking.openURL(
              "https://github.com/Ranger10sam/daywrite-29-11-2026",
            )
          }
        />
      </Card>
    </Screen>
  );
}
