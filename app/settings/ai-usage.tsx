import { ReflectionUsage } from "../../src/journal/ReflectionUsage";
import { JournalScreen } from "../../src/journal/ui";
import { useDaywriteStore } from "../../src/store/useDaywriteStore";

export default function AIUsagePage() {
  const owner = useDaywriteStore((state) => state.data.ownerId);
  return (
    <JournalScreen title="AI Usage" back>
      <ReflectionUsage key={owner} owner={owner} />
    </JournalScreen>
  );
}
