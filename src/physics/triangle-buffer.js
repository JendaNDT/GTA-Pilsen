// Jolt i ladicí kresba dostávají vlastní pole dlaždice. Pracovní místo se použije při její další stavbě.
export class TriangleBuffer {
  constructor(capacity = 4096) {
    this.values = new Float32Array(capacity);
    this.length = 0;
  }

  reserve(extra) {
    const needed = this.length + extra;
    if (needed <= this.values.length) return;
    const larger = new Float32Array(Math.max(needed, this.values.length * 2));
    larger.set(this.values);
    this.values = larger;
  }

  triangle(a, b, c) {
    this.reserve(9);
    const array = this.values,
      i = this.length;
    array[i] = a[0];
    array[i + 1] = a[1];
    array[i + 2] = a[2];
    array[i + 3] = b[0];
    array[i + 4] = b[1];
    array[i + 5] = b[2];
    array[i + 6] = c[0];
    array[i + 7] = c[1];
    array[i + 8] = c[2];
    this.length += 9;
  }

  append(values) {
    this.reserve(values.length);
    this.values.set(values, this.length);
    this.length += values.length;
  }

  snapshot() {
    return this.values.slice(0, this.length);
  }
}
