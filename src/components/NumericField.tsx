import { useState, type ComponentProps } from "react";
import { Field } from "./ui";

type NumericFieldProps = Omit<
  ComponentProps<typeof Field>,
  "value" | "onChangeText"
> & {
  value: number;
  onChangeValue: (value: number) => void;
};
export function NumericField({
  value,
  onChangeValue,
  ...props
}: NumericFieldProps) {
  const [draft, setDraft] = useState({
    numericValue: value,
    text: String(value),
  });
  // Reset only for an externally changed numeric value. Intermediate keyboard
  // input ("2.", "0.5", or empty) stays intact until the user changes it.
  // The guarded derived-state update avoids an effect and a stale extra paint.
  const externalChange = !Object.is(draft.numericValue, value);
  if (externalChange) setDraft({ numericValue: value, text: String(value) });
  return (
    <Field
      {...props}
      value={externalChange ? String(value) : draft.text}
      onChangeText={(text) => {
        setDraft({ numericValue: Number(text), text });
        onChangeValue(Number(text));
      }}
    />
  );
}
