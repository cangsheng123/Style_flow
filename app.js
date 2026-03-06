const paramsDef = [
  { key: "age", name: "年龄感", min: -1, max: 1, step: 0.01, value: 0 },
  { key: "smile", name: "微笑感", min: -1, max: 1, step: 0.01, value: 0 },
  { key: "temperature", name: "肤色温度", min: -1, max: 1, step: 0.01, value: 0 },
  { key: "lighting", name: "光照强度", min: -1, max: 1, step: 0.01, value: 0 },
  { key: "contrast", name: "对比度", min: -1, max: 1, step: 0.01, value: 0 },
  { key: "saturation", name: "饱和度", min: -1, max: 1, step: 0.01, value: 0 },
  { key: "hairHue", name: "发色倾向", min: -1, max: 1, step: 0.01, value: 0 },
  { key: "backgroundBlur", name: "背景虚化", min: 0, max: 1, step: 0.01, value: 0 },
];

const state = Object.fromEntries(paramsDef.map((p) => [p.key, p.value]));

const upload = document.getElementById("upload");
const slidersWrap = document.getElementById("sliders");
const resetBtn = document.getElementById("reset");
const downloadBtn = document.getElementById("download");
const hint = document.getElementById("hint");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });

const originalCanvas = document.createElement("canvas");
const originalCtx = originalCanvas.getContext("2d", { willReadFrequently: true });

function createSliders() {
  paramsDef.forEach((p) => {
    const item = document.createElement("div");
    item.className = "slider-item";

    const label = document.createElement("label");
    label.innerHTML = `<span>${p.name}</span><span id="v-${p.key}">${p.value.toFixed(2)}</span>`;

    const input = document.createElement("input");
    input.type = "range";
    input.min = p.min;
    input.max = p.max;
    input.step = p.step;
    input.value = p.value;
    input.id = p.key;

    input.addEventListener("input", () => {
      state[p.key] = Number(input.value);
      document.getElementById(`v-${p.key}`).textContent = Number(input.value).toFixed(2);
      render();
    });

    item.append(label, input);
    slidersWrap.appendChild(item);
  });
}

function clamp(v, min = 0, max = 255) {
  return Math.max(min, Math.min(max, v));
}

function applyEdits(pixels, width, height) {
  const { age, smile, temperature, lighting, contrast, saturation, hairHue, backgroundBlur } = state;

  const alpha = 1 + contrast * 0.6;
  const beta = lighting * 60;
  const satK = 1 + saturation * 0.9;

  for (let i = 0; i < pixels.length; i += 4) {
    let r = pixels[i];
    let g = pixels[i + 1];
    let b = pixels[i + 2];

    // contrast + lighting
    r = r * alpha + beta;
    g = g * alpha + beta;
    b = b * alpha + beta;

    // temperature
    r += temperature * 30;
    b -= temperature * 20;

    // saturation
    const gray = 0.299 * r + 0.587 * g + 0.114 * b;
    r = gray + (r - gray) * satK;
    g = gray + (g - gray) * satK;
    b = gray + (b - gray) * satK;

    pixels[i] = clamp(r);
    pixels[i + 1] = clamp(g);
    pixels[i + 2] = clamp(b);
  }

  // region effects
  const mouthY1 = Math.floor(height * 0.55);
  const mouthY2 = Math.floor(height * 0.78);
  const mouthX1 = Math.floor(width * 0.22);
  const mouthX2 = Math.floor(width * 0.78);

  const hairY = Math.floor(height * 0.33);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;

      // age: older = sharper contrast-ish, younger = mild smoothing look by bias to local mean approximation
      if (age > 0) {
        pixels[idx] = clamp(pixels[idx] + age * 10);
        pixels[idx + 1] = clamp(pixels[idx + 1] + age * 7);
      } else if (age < 0) {
        const soft = 1 + age * 0.15;
        pixels[idx] = clamp(pixels[idx] * soft + 128 * (1 - soft));
        pixels[idx + 1] = clamp(pixels[idx + 1] * soft + 128 * (1 - soft));
        pixels[idx + 2] = clamp(pixels[idx + 2] * soft + 128 * (1 - soft));
      }

      // smile region boost
      if (x >= mouthX1 && x <= mouthX2 && y >= mouthY1 && y <= mouthY2) {
        pixels[idx] = clamp(pixels[idx] + smile * 18);
        pixels[idx + 1] = clamp(pixels[idx + 1] + smile * 12);
      }

      // top region hue-like shift
      if (y <= hairY) {
        pixels[idx] = clamp(pixels[idx] + hairHue * 22);
        pixels[idx + 2] = clamp(pixels[idx + 2] - hairHue * 18);
      }
    }
  }

  if (backgroundBlur > 0) {
    const temp = new ImageData(new Uint8ClampedArray(pixels), width, height);
    const blurred = boxBlur(temp, width, height, Math.floor(1 + backgroundBlur * 4));

    const cx = width / 2;
    const cy = height * 0.45;
    const rx = width * 0.28;
    const ry = height * 0.42;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const inFace = nx * nx + ny * ny <= 1;
        if (!inFace) {
          pixels[idx] = blurred.data[idx];
          pixels[idx + 1] = blurred.data[idx + 1];
          pixels[idx + 2] = blurred.data[idx + 2];
        }
      }
    }
  }
}

function boxBlur(imageData, width, height, radius) {
  if (radius <= 1) return imageData;
  const src = imageData.data;
  const out = new Uint8ClampedArray(src.length);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          const idx = (yy * width + xx) * 4;
          r += src[idx];
          g += src[idx + 1];
          b += src[idx + 2];
          a += src[idx + 3];
          n++;
        }
      }
      const i = (y * width + x) * 4;
      out[i] = r / n;
      out[i + 1] = g / n;
      out[i + 2] = b / n;
      out[i + 3] = a / n;
    }
  }

  return new ImageData(out, width, height);
}

function render() {
  if (!originalCanvas.width) return;

  ctx.drawImage(originalCanvas, 0, 0);
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  applyEdits(frame.data, canvas.width, canvas.height);
  ctx.putImageData(frame, 0, 0);
}

upload.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const maxW = 960;
      const scale = Math.min(1, maxW / img.width);
      canvas.width = Math.floor(img.width * scale);
      canvas.height = Math.floor(img.height * scale);
      originalCanvas.width = canvas.width;
      originalCanvas.height = canvas.height;
      originalCtx.drawImage(img, 0, 0, canvas.width, canvas.height);
      hint.textContent = "";
      render();
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

resetBtn.addEventListener("click", () => {
  paramsDef.forEach((p) => {
    state[p.key] = p.value;
    const slider = document.getElementById(p.key);
    slider.value = p.value;
    document.getElementById(`v-${p.key}`).textContent = p.value.toFixed(2);
  });
  render();
});

downloadBtn.addEventListener("click", () => {
  if (!canvas.width) return;
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = "styleflow-lite-result.png";
  a.click();
});

createSliders();
