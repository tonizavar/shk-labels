"use strict";

const permutation = [1, 5, 7, 6, 2, 8, 3, 0, 9, 4];
const russianKeys = "йцукенгшщзхъфывапролджэячсмитьбюё";
const latinKeys = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const itemNumberPattern = /^[1-9][0-9]{0,11}$/;

function checkDigit(digits) {
  let state = 0;
  for (let offset = 0; offset < digits.length; offset++) {
    let digit = Number(digits[digits.length - 1 - offset]);
    for (let count = (offset + 1) % 8; count > 0; count--) {
      digit = permutation[digit];
    }

    // The dihedral group pairs a rotation modulo five with a reflection flag.
    const reflected = state >= 5;
    const rotation = (state % 5 + (reflected ? -(digit % 5) : digit % 5) + 5) % 5;
    state = rotation + (reflected !== (digit >= 5) ? 5 : 0);
  }
  return state < 5 ? (5 - state) % 5 : state;
}

function encodeItemNumber(number) {
  const split = Math.max(0, number.length - 6);
  const checksum = 16 * checkDigit(number.slice(0, split)) + checkDigit(number.slice(split));
  let value = (BigInt(number) << 8n) | BigInt(checksum);
  const bytes = Array(6);
  for (let index = bytes.length - 1; index >= 0; index--) {
    bytes[index] = Number(value & 255n);
    value >>= 8n;
  }
  return "*" + btoa(String.fromCharCode(...bytes));
}

function normalizeScan(value) {
  return value.replace(/[а-яё.]/gi, (character) => {
    if (character === ".") return "/";
    const lower = character.toLowerCase();
    const key = latinKeys[russianKeys.indexOf(lower)];
    return lower === character ? key : key.toUpperCase();
  });
}

function resolveItemNumber(value) {
  if (itemNumberPattern.test(value)) return value;
  if (!value.startsWith("*")) throw new Error("Введи номер ШК от 1 до 12 цифр без начального нуля.");

  const payload = normalizeScan(value);
  if (/^\*[A-Za-z0-9+/]{8}$/.test(payload)) {
    const numberBytes = atob(payload.slice(1)).slice(0, 5);
    let number = 0;
    for (const byte of numberBytes) number = number * 256 + byte.charCodeAt(0);
    const digits = String(number);
    if (itemNumberPattern.test(digits) && encodeItemNumber(digits) === payload) return digits;
  }

  throw new Error("Код со сканера не прошёл проверку. Отсканируй этикетку ещё раз или введи номер ШК.");
}

const canvas = document.querySelector("#label");
const context = canvas.getContext("2d");
const bars = document.createElement("canvas");

function makeQr(payload, version) {
  const matrix = qrcode(version, "M");
  matrix.addData(payload, "Byte");
  matrix.make();
  return matrix;
}

function paintQr(matrix, x, y, moduleSize) {
  const count = matrix.getModuleCount();
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (matrix.isDark(row, column)) {
        context.fillRect(x + column * moduleSize, y + row * moduleSize, moduleSize, moduleSize);
      }
    }
  }
}

function paintLabel(number, payload) {
  const large = makeQr(payload, 3);
  const small = makeQr(payload, 2);
  JsBarcode(bars, payload, {
    format: "CODE128", width: 2, height: 100, margin: 0, displayValue: false
  });

  context.fillStyle = "#fff";
  context.fillRect(0, 0, 640, 640);
  context.fillStyle = "#000";
  paintQr(large, 184, 48, 14);
  paintQr(small, 32, 32, 4);
  paintQr(small, 32, 506, 4);
  paintQr(small, 510, 506, 4);
  context.save();
  context.translate(132, 158 + Math.floor((304 - bars.width) / 4) * 2);
  context.rotate(Math.PI / 2);
  context.drawImage(bars, 0, 0);
  context.restore();

  const split = Math.max(0, number.length - 4);
  context.textAlign = "right";
  context.textBaseline = "alphabetic";
  context.font = "31px Arial, sans-serif";
  context.fillText(number.slice(0, split), 486, 512);
  context.font = "83px Arial, sans-serif";
  context.fillText(number.slice(split), 471, 590);
}

const exampleNumber = "12345678901";
const form = document.querySelector("#form");
const input = document.querySelector("#shk");
const error = document.querySelector("#error");
const payloadField = document.querySelector("#payload");
const download = document.querySelector("#download");
const print = document.querySelector("#print");
const sample = document.querySelector("#sample");
const feedback = document.querySelector("#feedback");
let current = "";
let feedbackTimer;

function showFeedback(message) {
  clearTimeout(feedbackTimer);
  feedback.textContent = message;
  feedbackTimer = setTimeout(() => { feedback.textContent = ""; }, 4200);
}

function setLabel(number, isSample) {
  const payload = encodeItemNumber(number);
  paintLabel(number, payload);
  canvas.setAttribute("aria-label", isSample ? "Образец этикетки с QR и штрихкодом" : `Этикетка ШК ${number}`);
  payloadField.value = isSample ? "" : payload;
  current = isSample ? "" : number;
  sample.hidden = !isSample;
  download.disabled = print.disabled = isSample;
  document.body.classList.toggle("print-ready", !isSample);
}

input.addEventListener("input", () => {
  error.hidden = true;
  input.removeAttribute("aria-invalid");
  if (current) setLabel(exampleNumber, true);
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    setLabel(resolveItemNumber(input.value.trim()), false);
    error.hidden = true;
    input.removeAttribute("aria-invalid");
    input.select();
  } catch (problem) {
    if (current) setLabel(exampleNumber, true);
    error.textContent = problem.message;
    error.hidden = false;
    input.setAttribute("aria-invalid", "true");
    input.focus();
  }
});

document.querySelector("#example").addEventListener("click", () => {
  input.value = exampleNumber;
  form.requestSubmit();
});

payloadField.addEventListener("focus", () => payloadField.select());

download.addEventListener("click", () => {
  const link = document.createElement("a");
  link.download = `WB-${current}.png`;
  link.href = canvas.toDataURL("image/png");
  document.body.append(link);
  link.click();
  link.remove();
});

print.addEventListener("click", () => window.print());

document.querySelector("#share").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(location.origin + location.pathname);
    showFeedback("Ссылка скопирована");
  } catch {
    showFeedback("Можно скопировать ссылку из адресной строки браузера.");
  }
});

setLabel(exampleNumber, true);
