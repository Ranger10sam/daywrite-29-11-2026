import { requireOptionalNativeModule } from "expo-modules-core";
export interface DaywriteWidgetsModule {
  playOffers(products: string[]): Promise<string>;
  playPurchase(
    product: string,
    basePlan: string,
    offer: string | null,
    account: string,
  ): Promise<string>;
  playRestore(): Promise<string>;
  updateSnapshot(json: string): Promise<void>;
  clearSnapshot(): Promise<void>;
  renderAchievement(json: string): Promise<string>;
  startVoice(): Promise<string>;
  stopVoice(): Promise<void>;
  cancelVoice(): Promise<void>;
}
export default requireOptionalNativeModule<DaywriteWidgetsModule>(
  "DaywriteWidgets",
);
