import { readTable, coefficient } from "./csv.js";

const byId = id => document.getElementById(id);
const put = (id, text) => { byId(id).textContent = text; };
const litres = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const precise = new Intl.NumberFormat("ko-KR", { maximumSignificantDigits: 15 });
const displayedProduct = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 12 });
const emptyValue = "—";
const components = [
  { key: "green", column: "녹색_L_kg" },
  { key: "blue", column: "청색_L_kg" },
  { key: "grey", column: "회색_L_kg" },
];
const foodColumns = ["품목명", "생산지역", ...components.map(c => c.column), "원문단위", "발표연도", "산정범위", "자료명", "표쪽", "출처URL"];
const productColumns = ["회사", "모델명", "인증연도", "기준단위", "인증값", "지표단위", "자료명", "출처URL", "수치표URL"];
let foods = [];
let products = [];

function externalLink(id, url) {
  const anchor = byId(id);
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
    anchor.href = parsed.href;
    anchor.hidden = false;
  } catch {
    anchor.removeAttribute("href");
    anchor.hidden = true;
  }
}

function setOptions(id, rows, label, first = 0) {
  const select = byId(id);
  select.replaceChildren(...rows.map((row, index) => new Option(label(row), String(index))));
  select.selectedIndex = Math.max(first, 0);
  select.disabled = false;
}

function inputError(id, messageId, message) {
  byId(id).setAttribute("aria-invalid", String(Boolean(message)));
  put(messageId, message);
}

function showFood() {
  const item = foods[byId("food-select").selectedIndex];
  if (!item) return;
  put("food-scope", item["산정범위"]);
  put("food-source-name", item["자료명"]);
  put("food-region-year", item["생산지역"] + " · " + item["발표연도"]);
  put("food-locator", item["원문단위"] + " · " + item["표쪽"]);
  externalLink("food-link", item["출처URL"]);

  const grams = byId("mass").valueAsNumber;
  const kg = grams / 1000;
  const validMass = Number.isFinite(grams) && grams >= 0;
  const hasBoth = item.green !== null && item.blue !== null;
  const subtotal = hasBoth ? kg * item.green + kg * item.blue : null;
  const overflow = validMass && (components.some(c => item[c.key] !== null && !Number.isFinite(kg * item[c.key]))
    || (hasBoth && !Number.isFinite(subtotal)));
  const valid = validMass && !overflow;
  inputError("mass", "mass-error", !validMass ? "0 이상의 조리 전 중량을 입력해 주세요." : overflow ? "계산 가능한 범위의 중량을 입력해 주세요." : "");

  const totalText = !valid ? emptyValue : hasBoth ? litres.format(subtotal) : "산정 불가";
  put("food-total", totalText);
  byId("food-total").classList.toggle("word", valid && !hasBoth);
  byId("food-total-unit").hidden = !valid || !hasBoth;

  for (const { key } of components) {
    const factor = item[key];
    const missing = factor === null;
    const result = !valid ? emptyValue : missing ? "미산정" : litres.format(kg * factor) + " L";
    put(key + "-result", result);
    byId(key + "-result").classList.toggle("missing", missing && valid);
    const expression = !valid ? emptyValue : missing ? "미산정" :
      precise.format(grams) + " g → " + precise.format(kg) + " kg × " + precise.format(factor) + " L/kg = " + result;
    put(key + "-equation", expression);
  }
  const showBar = valid && hasBoth && subtotal > 0;
  const greenPercent = showBar ? 100 * ((kg * item.green) / subtotal) : 0;
  byId("green-segment").style.width = greenPercent + "%";
  byId("blue-segment").style.width = (showBar ? 100 - greenPercent : 0) + "%";
}

function showProduct() {
  const item = products[byId("product-select").selectedIndex];
  if (!item) return;
  const basis = item["기준단위"];
  const unit = item["지표단위"];
  const factor = item.factor;
  const sourceValue = factor === null ? "미산정" : precise.format(factor) + " " + unit + "/" + basis;
  put("product-model", item["회사"] + " · " + item["모델명"]);
  put("product-source-name", item["자료명"]);
  put("product-year", item["인증연도"] + "년");
  put("product-factor", sourceValue);
  externalLink("product-link", item["출처URL"]);
  externalLink("product-table-link", item["수치표URL"]);

  const countable = basis === "개";
  const input = byId("quantity");
  input.disabled = !countable;
  const count = input.valueAsNumber;
  const valid = Number.isSafeInteger(count) && count >= 0;
  let totalText = emptyValue;
  let resultUnit = "";
  let expression = emptyValue;
  let message = "";
  if (!countable) {
    totalText = "자료 조회용";
    expression = "이 자료의 기준 단위는 ‘" + basis + "’입니다. 원문 인증값은 " + sourceValue + "입니다.";
  } else if (!valid) {
    message = "제품 수량은 0 이상의 정수로 입력해 주세요.";
  } else if (factor === null) {
    totalText = "미산정";
    expression = "원자료에 제품당 인증값이 없습니다.";
  } else if (!Number.isFinite(count * factor)) {
    message = "계산 가능한 범위의 수량을 입력해 주세요.";
  } else {
    totalText = displayedProduct.format(count * factor);
    resultUnit = unit;
    expression = item["인증연도"] + "년 인증값 " + sourceValue + " × " + precise.format(count) + "개";
  }
  put("product-total", totalText);
  byId("product-total").classList.toggle("word", !countable || totalText === "미산정");
  put("product-total-unit", resultUnit);
  put("product-equation", expression);
  inputError("quantity", "quantity-error", message);
}

async function loadFoods() {
  try {
    const raw = await readTable("./data/foods.csv", foodColumns);
    const names = new Map();
    foods = raw.map(row => {
      names.set(row["품목명"], (names.get(row["품목명"]) ?? 0) + 1);
      const item = { ...row };
      for (const { key, column } of components) item[key] = coefficient(row[column], row["품목명"] + " " + column);
      return item;
    });
    setOptions("food-select", foods, row => names.get(row["품목명"]) === 1 ? row["품목명"] :
      [row["품목명"], row["자료명"], row["발표연도"], row["생산지역"]].join(" · "),
      foods.findIndex(row => row["품목명"] === "무"));
    showFood();
    byId("food-load").hidden = true;
  } catch (error) {
    put("food-load", "식재료 CSV를 읽지 못했습니다. " + error.message);
  }
}

async function loadProducts() {
  try {
    const raw = await readTable("./data/products.csv", productColumns);
    products = raw.map(row => ({ ...row, factor: coefficient(row["인증값"], row["모델명"]) }));
    setOptions("product-select", products, row => row["회사"] + " · " + row["모델명"]);
    showProduct();
    byId("product-load").hidden = true;
  } catch (error) {
    put("product-load", "제품 CSV를 읽지 못했습니다. " + error.message);
  }
}
const scenarioColumns = ["scenario", "direct_m3_day", "power_kwh_day"];
const scenarioNames = new Map([
  ["baseline", "기준"],
  ["process", "공정 개선"],
  ["electricity", "전력 개선"],
]);
const scenarioNumber = new Intl.NumberFormat("ko-KR", {
  maximumSignificantDigits: 12,
});

function requiredScenarioNumber(raw, label) {
  const value = coefficient((raw ?? "").trim(), label);
  if (value === null) {
    throw new Error(`${label}: 빈칸은 허용되지 않습니다.`);
  }
  return value; // 0도 유효
}

function drawScenarioChart(rows) {
  const canvas = byId("scenario-chart");
  canvas.width = 720;
  canvas.height = 360;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const left = 80;
  const right = 690;
  const top = 65;
  const bottom = 305;
  const plotHeight = bottom - top;

  const maxTotal = rows.reduce((max, row) => Math.max(max, row.T), 0);
  const axisMax = maxTotal > 0 ? maxTotal : 1;
  const heightOf = value => (value / axisMax) * plotHeight;
  const format = new Intl.NumberFormat("ko-KR", {
    maximumSignificantDigits: 4,
  });

  const directColor = "#217052";
  const indirectColor = "#2563a8";
  const textColor = "#20312d";

  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = "16px sans-serif";
  ctx.textBaseline = "middle";

  // 범례와 세로축 단위
  ctx.textAlign = "left";
  ctx.fillStyle = directColor;
  ctx.fillRect(left, 16, 16, 16);
  ctx.fillStyle = textColor;
  ctx.fillText("직접(D)", left + 23, 24);
  ctx.fillStyle = indirectColor;
  ctx.fillRect(left + 112, 16, 16, 16);
  ctx.fillStyle = textColor;
  ctx.fillText("간접(I)", left + 135, 24);
  ctx.textAlign = "right";
  ctx.fillText("m³/일", left - 10, top - 24);

  // 세로축 눈금과 가로 격자선
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = axisMax * (tick / 4);
    const y = bottom - heightOf(value);
    ctx.fillStyle = "#d7e0dd";
    ctx.fillRect(left, y, right - left, 1);
    ctx.fillStyle = textColor;
    ctx.fillText(format.format(value), left - 10, y);
  }

  ctx.fillRect(left, top, 1, plotHeight);
  ctx.fillRect(left, bottom, right - left, 1);

  // 시나리오마다 막대 하나: 아래에 D, 그 위에 I
  const slotWidth = (right - left) / rows.length;
  const barWidth = Math.min(100, slotWidth * 0.6);

  rows.forEach(({ name, D, I, T }, index) => {
    const center = left + (index + 0.5) * slotWidth;
    const x = center - barWidth / 2;
    const directHeight = heightOf(D);
    const indirectHeight = heightOf(I);

    ctx.fillStyle = directColor;
    ctx.fillRect(x, bottom - directHeight, barWidth, directHeight);

    ctx.fillStyle = indirectColor;
    ctx.fillRect(
      x, bottom - directHeight - indirectHeight, barWidth, indirectHeight
    );

    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.fillText(name, center, bottom + 24, slotWidth - 8);
    ctx.fillText(format.format(T), center, bottom - heightOf(T) - 12);
  });
}

async function loadScenarios() {
  const status = byId("scenario-status");
  const results = byId("scenario-results");

  try {
    const raw = await readTable("./data/scenarios.csv", scenarioColumns);

    // 같은 이름처럼 보이지만, 첨부 CSV에는 숫자 1이 들어 있습니다.
    const waterKey = Object.hasOwn(raw[0], "water_l_kwh")
      ? "water_l_kwh"
      : Object.hasOwn(raw[0], "water_1_kwh")
        ? "water_1_kwh"
        : null;
    if (waterKey === null) {
      throw new Error("전력 물 원단위 열(water_l_kwh 또는 water_1_kwh)이 없습니다.");
    }

    const rows = raw.map((row, index) => {
      const label = `시나리오 자료 ${index + 1}번째 행`;
      const id = row.scenario.trim();
      if (!id) throw new Error(`${label}의 scenario가 비어 있습니다.`);

      const D = requiredScenarioNumber(row.direct_m3_day, `${label} direct_m3_day`);
      const power = requiredScenarioNumber(row.power_kwh_day, `${label} power_kwh_day`);
      const water = requiredScenarioNumber(row[waterKey], `${label} ${waterKey}`);
      const I = (power * water) / 1000;
      const T = D + I;

      if (!Number.isFinite(I) || !Number.isFinite(T)) {
        throw new Error(`${label}의 계산 결과가 표시 가능한 범위를 벗어났습니다.`);
      }
      return { name: scenarioNames.get(id) ?? id, D, I, T };
    });

    const tableRows = rows.map(({ name, D, I, T }) => {
      const tr = document.createElement("tr");
      const th = document.createElement("th");
      th.scope = "row";
      th.textContent = name;
      tr.append(th);

      for (const value of [D, I, T]) {
        const td = document.createElement("td");
        td.textContent = scenarioNumber.format(value);
        tr.append(td);
      }
      return tr;
    });

    byId("scenario-rows").replaceChildren(...tableRows);
    drawScenarioChart(rows);
    results.hidden = false;
    status.hidden = true;
  } catch (error) {
    results.hidden = true;
    status.hidden = false;
    put("scenario-status", "시나리오 자료를 표시할 수 없습니다. " + error.message);
  }
}
const tabs = [byId("tab-food"), byId("tab-industry")];
function activate(index) {
  tabs.forEach((tab, i) => {
    const active = i === index;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    byId(tab.getAttribute("aria-controls")).hidden = !active;
  });
  put("intro", index === 0 ? "식재료의 중량을 바꾸며 국내 재배 단계에서 소비된 물의 양을 살펴보세요." :
    "제품 수량에 해당하는 인증값을 구하고, 국내 사업장 전체의 연간 물수지를 검산해 보세요.");
}
tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => activate(i));
  tab.addEventListener("keydown", event => {
    const target = { ArrowRight: 1 - i, ArrowLeft: 1 - i, Home: 0, End: 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    activate(target);
    tabs[target].focus();
  });
});

function resetFeedback() {
  put("balance-feedback", "");
  byId("balance-guess").removeAttribute("aria-invalid");
}
byId("balance-guess").addEventListener("input", resetFeedback);
byId("balance-form").addEventListener("submit", event => {
  event.preventDefault();
  const value = byId("balance-guess").value.trim();
  const valid = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value);
  const readValue = id => Number(byId(id).textContent.replaceAll(",", ""));
  const withdrawal = readValue("withdrawn");
  const discharge = readValue("discharged");
  const difference = withdrawal - discharge;
  const correct = valid && Number(value.replaceAll(",", "")) === difference;
  const equation = precise.format(withdrawal) + " − " + precise.format(discharge) + " = " + precise.format(difference) + "천 m³/년";
  const matchesReport = difference === readValue("reported-consumption");
  const message = !valid ? "0 이상의 소비량을 숫자로 입력해 주세요." : correct ?
    equation + "입니다. " + (matchesReport ? "공시 소비량과 일치합니다." : "공시 소비량과 차이가 있습니다.") :
    "공시 소비량과 다릅니다. 단위를 유지한 채 취수량에서 방류량을 빼 보세요.";
  byId("balance-feedback").dataset.state = correct ? "success" : "error";
  byId("balance-guess").setAttribute("aria-invalid", String(!valid));
  put("balance-feedback", message);
});
byId("food-select").addEventListener("change", showFood);
byId("mass").addEventListener("input", showFood);
byId("product-select").addEventListener("change", showProduct);
byId("quantity").addEventListener("input", showProduct);
loadFoods();
loadProducts();
loadFoods();
loadProducts();
loadScenarios();
