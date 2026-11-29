// Číselné meze se předávají v pořadí min ≤ max.
export function clamp(value, min, max) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function clamp01(value) {
  // Podíl na dolní mezi používá kladnou nulu.
  return clamp(value, 0, 1) + 0;
}
