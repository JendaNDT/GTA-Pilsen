// Skupiny hlasitosti a vyvážení zvuků (E100). Čisté funkce bez Web Audio.

export const GROUPS = ['vozidla', 'efekty', 'prostredi', 'hlaseni', 'rozhrani'];

// Cílová hlasitost typických situací v dB vůči vlastnímu autu zevnitř při 50 km/h (měří
// tools/zvuky/zaznam_mixu.mjs). Vychází ze skutečných hlasitostí v dB(A): v autě asi 65 dB,
// projíždějící auto v 6 m asi 70 dB, tramvaj v 8 m asi 72 dB, vzdálené město 50–55 dB.
// Náraz a klakson jsou ve skutečnosti mnohem hlasitější, ve hře jsou ztlumené kvůli poslechu.
// Hlášení musí být srozumitelné nad motorem, odměna nesmí přehlušit provoz.
export const MIX_TARGETS = {
  'projizdejici-auto': 4,
  tramvaj: 4,
  naraz: 8,
  klakson: 8,
  hlaseni: 6,
  mesto: -13,
  odmena: 0,
};

// Základní zesílení skupin po vyvážení. Hráč je násobí svým nastavením 0–1.
// Podle výchozího měření E100: hlášení o 9 dB nad cílem, efekty o 2 dB, město o 2 dB.
export const GROUP_BASE = { vozidla: 1, efekty: 0.8, prostredi: 0.8, hlaseni: 0.355, rozhrani: 1 };

// Doladění jednotlivých nahraných zvuků uvnitř skupiny podle výchozího měření E100:
// projíždějící auto bylo o 6,7 dB pod cílem, tramvaj o 4,6 dB pod ním, klakson po úpravě
// skupiny efektů o 2,6 dB nad ním.
export const VOICE_TRIM = { ciziAuto: 2.15, mhd: 1.7, klakson: 0.75 };

function clamp01(value) {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 1));
}

// Uložené hlasitosti: chybějící nebo poškozené hodnoty jsou 100 %.
export function normalizeVolumes(saved) {
  return Object.fromEntries(GROUPS.map((group) => [group, clamp01(Number(saved?.[group] ?? 1))]));
}

export function groupGain(group, volumes, base = GROUP_BASE) {
  return (base[group] ?? 1) * normalizeVolumes(volumes)[group];
}

// Do které skupiny patří jednorázový zvuk a smyčka s místem.
export function effectGroup(kind) {
  return kind === 'speech' ? 'hlaseni' : 'efekty';
}

export function loopGroup(kind) {
  return kind === 'water' || kind === 'weir' || kind === 'forge' ? 'prostredi' : 'vozidla';
}
