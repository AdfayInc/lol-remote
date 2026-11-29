// Como se esta viendo la web: en el navegador, a pantalla completa o como app de la pantalla de inicio.
import { signal } from "@preact/signals";

export const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

// Abierta desde el icono de la pantalla de inicio (sin barras del navegador).
export const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;

// El iPhone no deja a una pagina ponerse a pantalla completa por si sola; Android si.
export const canFullscreen = !standalone && !!document.documentElement.requestFullscreen && document.fullscreenEnabled !== false;

export const fullscreen = signal(!!document.fullscreenElement);
document.addEventListener("fullscreenchange", () => (fullscreen.value = !!document.fullscreenElement));

export function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
}

// Vibracion corta al tocar: da la respuesta fisica de un boton. Solo Android.
export function tapFeedback() {
  document.addEventListener(
    "pointerdown",
    e => e.target.closest?.("button:not(:disabled)") && navigator.vibrate?.(8),
    { passive: true },
  );
}
