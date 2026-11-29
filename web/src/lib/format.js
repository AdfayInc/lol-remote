export const mmss = s => {
  s = Math.max(0, Math.floor(s));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};

// Minusculas y sin acentos, para que "leon" encuentre "León".
export const fold = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
