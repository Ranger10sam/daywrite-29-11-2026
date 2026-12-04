import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { normalizeTags } from "./tags";
import { JListText, useJournalColors, journalStyles as s } from "./ui";
export function TagPicker({
  value,
  existing,
  onChange,
  disabled = false,
}: {
  value: string[];
  existing: string[];
  onChange: (tags: string[]) => void;
  disabled?: boolean;
}) {
  const c = useJournalColors();
  const [query, setQuery] = useState("");
  const candidate = normalizeTags([query])[0];
  const suggestions = [...new Set(existing)]
    .filter(
      (t) => !value.includes(t) && t.includes(query.trim().toLocaleLowerCase()),
    )
    .slice(0, 6);
  const add = (tag: string) => {
    onChange(normalizeTags([...value, tag]));
    setQuery("");
  };
  return (
    <View style={{ gap: 10 }}>
      <JListText style={{ fontFamily: "Nunito_700Bold" }}>Tags</JListText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
        {value.map((tag) => (
          <Pressable
            key={tag}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`Remove tag ${tag}`}
            onPress={() => onChange(value.filter((t) => t !== tag))}
            style={{
              paddingVertical: 8,
              paddingHorizontal: 12,
              backgroundColor: c.soft,
              borderRadius: 18,
            }}
          >
            <JListText style={{ fontSize: 12 }}>{tag} ×</JListText>
          </Pressable>
        ))}
      </View>
      <TextInput
        accessibilityLabel="Add tags"
        placeholder="Find a tag or create your own"
        placeholderTextColor={c.muted}
        editable={!disabled && value.length < 12}
        maxLength={32}
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={() => {
          if (candidate) add(candidate);
        }}
        style={[
          s.input,
          {
            padding: 12,
            borderRadius: 16,
            backgroundColor: c.surface,
            color: c.ink,
          },
        ]}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
        {suggestions.map((tag) => (
          <Pressable
            key={tag}
            disabled={disabled || value.length >= 12}
            accessibilityRole="button"
            accessibilityLabel={`Add tag ${tag}`}
            onPress={() => add(tag)}
            style={{
              padding: 9,
              borderWidth: 1,
              borderColor: c.line,
              borderRadius: 15,
            }}
          >
            <JListText style={{ fontSize: 12 }}>+ {tag}</JListText>
          </Pressable>
        ))}
        {!!candidate &&
          !existing.includes(candidate) &&
          !value.includes(candidate) && (
            <Pressable
              disabled={disabled || value.length >= 12}
              accessibilityRole="button"
              accessibilityLabel={`Create tag ${candidate}`}
              onPress={() => add(candidate)}
              style={{ padding: 9 }}
            >
              <JListText style={{ color: c.lavender, fontSize: 12 }}>
                + Create “{candidate}” on save
              </JListText>
            </Pressable>
          )}
      </View>
    </View>
  );
}
