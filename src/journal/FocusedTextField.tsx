import { useState } from "react";
import {
  Platform,
  Pressable,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import {
  JAction,
  JListText,
  JournalModal,
  useJournalColors,
  journalStyles as s,
} from "./ui";

// Android gives input its own window so the journal behind it keeps its layout.
export function FocusedTextField(props: TextInputProps) {
  const [open, setOpen] = useState(false);
  const c = useJournalColors();
  if (Platform.OS !== "android") return <TextInput {...props} />;
  const close = () => setOpen(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.accessibilityLabel}
        disabled={props.editable === false}
        onPress={() => setOpen(true)}
        style={{
          minHeight: 148,
          borderWidth: 1,
          borderColor: c.line,
          borderRadius: 18,
          padding: 14,
        }}
      >
        <JListText
          numberOfLines={6}
          style={{ color: props.value ? c.ink : c.muted }}
        >
          {props.value || props.placeholder}
        </JListText>
      </Pressable>
      {open && (
        <JournalModal
          title={props.accessibilityLabel || "Write a little"}
          keyboardFocus
          onClose={close}
        >
          <View style={{ padding: 16, flex: 1, gap: 12 }}>
            <TextInput
              {...props}
              autoFocus
              style={[
                s.input,
                {
                  flex: 1,
                  color: c.ink,
                  textAlignVertical: "top",
                  borderColor: c.line,
                  borderWidth: 1,
                  borderRadius: 16,
                  padding: 12,
                },
              ]}
            />
            <JAction label="Done" onPress={close} />
          </View>
        </JournalModal>
      )}
    </>
  );
}
