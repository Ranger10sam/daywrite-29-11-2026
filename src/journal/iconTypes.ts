export type AppIconName =
  | "today"
  | "logs"
  | "insights"
  | "settings"
  | "account"
  | "appearance"
  | "privacy"
  | "about"
  | "back"
  | "next"
  | "close"
  | "mic"
  | "learning"
  | "open";

export type AppIconProps = {
  name: AppIconName;
  color: string;
  size?: number;
  active?: boolean;
  trigger?: number;
};
