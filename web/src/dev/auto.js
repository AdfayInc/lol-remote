// Solo desarrollo: ?click=<selector>|<selector> pulsa esos elementos en orden al cargar,
// para abrir un panel o una pantalla concreta sin tocar nada (util para capturas).
const steps = new URLSearchParams(location.search).get("click");
if (steps) {
  steps.split("|").forEach((sel, i) => setTimeout(() => document.querySelector(sel)?.click(), 900 + i * 600));
}
