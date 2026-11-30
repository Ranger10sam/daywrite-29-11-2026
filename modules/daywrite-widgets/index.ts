import { requireOptionalNativeModule } from 'expo-modules-core';
export interface DaywriteWidgetsModule { updateSnapshot(json: string): Promise<void>; clearSnapshot(): Promise<void>; renderAchievement(json: string): Promise<string>; startVoice(): Promise<string>; stopVoice(): Promise<void>; cancelVoice(): Promise<void> }
export default requireOptionalNativeModule<DaywriteWidgetsModule>('DaywriteWidgets');
