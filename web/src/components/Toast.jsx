import { toast } from "../state/toast.js";

export function Toast() {
  const t = toast.value;
  if (!t) return null;
  return (
    <div class={`cut toast ${t.info ? "info" : ""}`} role="status">
      {t.msg}
    </div>
  );
}
