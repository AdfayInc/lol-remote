import { signal } from "@preact/signals";

export const toast = signal(null); // { msg, info }

let timer;
export function notify(msg, info = false) {
  toast.value = { msg, info };
  clearTimeout(timer);
  timer = setTimeout(() => (toast.value = null), 3500);
}
