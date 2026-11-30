import { useState, type ReactNode } from "react";
import { Modal, ScrollView, View } from "react-native";
import { useTheme } from "../theme/useTheme";
import { Button, Card, Label, Title } from "./ui";

export function SetupDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal transparent animationType="none" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: "#0008",
          justifyContent: "center",
          padding: 20,
        }}
      >
        <Card
          style={{
            maxHeight: "85%",
            width: "100%",
            maxWidth: 560,
            alignSelf: "center",
          }}
        >
          <ScrollView contentContainerStyle={{ gap: 14 }}>
            <Title small>{title}</Title>
            {children}
          </ScrollView>
          <Button label="Close" variant="secondary" onPress={onClose} />
        </Card>
      </View>
    </Modal>
  );
}

export function SetupHelp({
  topic,
  children,
}: {
  topic: string;
  children: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ alignSelf: "flex-start" }}>
      <Button
        label={`Help: ${topic}`}
        icon="help-circle-outline"
        variant="ghost"
        onPress={() => setOpen(true)}
      />
      {open && (
        <SetupDialog title={topic} onClose={() => setOpen(false)}>
          <Label>{children}</Label>
        </SetupDialog>
      )}
    </View>
  );
}

type Slot = { id: string; title: string; start: number; end: number };
export function OverlapWarning({
  overlaps,
  timezone,
  onEdit,
}: {
  overlaps: [Slot, Slot][];
  timezone: string;
  onEdit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const t = useTheme();
  if (!overlaps.length) return null;
  const date = new Intl.DateTimeFormat(undefined, {
    timeZone: timezone,
    dateStyle: "medium",
    timeStyle: "short",
  });
  const time = new Intl.DateTimeFormat(undefined, {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <>
      <Button
        label={`Schedule overlaps (${overlaps.length})`}
        icon="warning-outline"
        variant="secondary"
        onPress={() => setOpen(true)}
      />
      {open && (
        <SetupDialog title="Schedule overlaps" onClose={() => setOpen(false)}>
          <Label muted>
            Bars use the same time scale in each pair. Times are shown in{" "}
            {timezone}.
          </Label>
          {overlaps.map(([first, second]) => {
            const start = Math.min(first.start, second.start);
            const span = Math.max(first.end, second.end) - start;
            return (
              <Card
                key={`${first.start}:${second.id}:${second.start}`}
                style={{ gap: 8 }}
              >
                <Label muted>{date.format(start)}</Label>
                {[first, second].map((slot, i) => (
                  <View key={slot.id} style={{ gap: 4 }}>
                    <Label>
                      {i + 1}. {slot.title} · {time.format(slot.start)}–
                      {time.format(slot.end)}
                    </Label>
                    <View
                      style={{
                        height: 9,
                        backgroundColor: t.secondary,
                        borderRadius: 5,
                      }}
                    >
                      <View
                        style={{
                          marginLeft: `${((slot.start - start) / span) * 100}%`,
                          width: `${((slot.end - slot.start) / span) * 100}%`,
                          height: 9,
                          borderRadius: 5,
                          backgroundColor: i === 0 ? t.strong : t.accent,
                        }}
                      />
                    </View>
                  </View>
                ))}
              </Card>
            );
          })}
          <Button
            label="Edit my schedule"
            onPress={() => {
              setOpen(false);
              onEdit();
            }}
          />
        </SetupDialog>
      )}
    </>
  );
}
