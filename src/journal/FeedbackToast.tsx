import { useEffect } from "react";
import { useToast } from "../components/Toast";
// User-facing errors are transient feedback, never permanent page content.
export function FeedbackToast({ message }: { message?: string | null }) {
  const toast = useToast();
  useEffect(() => {
    if (message) toast(message, "error");
  }, [message, toast]);
  return null;
}
