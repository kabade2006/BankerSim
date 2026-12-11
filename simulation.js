
"use strict";

const $ = id => document.getElementById(id);
const resourceName = j => String.fromCharCode(65 + j);
const vec = v => v.join(", ");

let dims = { n: 0, m: 0 };
let pending = null;
let lastAnalysis = null;

// 1. NEED MATRIX
function computeNeed(allocation, maximum) {
  return maximum.map((row, i) =>
    row.map((max, j) => max - allocation[i][j])
  );
}

// 2. SAFETY ALGORITHM
function runSafety(allocation, need, available) {
  const n = allocation.length;
  const work = [...available];
  const finish = Array(n).fill(false);
  const sequence = [];
  const trace = [];

  let skipped = 0;
  let i = 0;

  while (sequence.length < n && skipped < n) {
    if (!finish[i]) {
      const before = [...work];
      const ok = need[i].every((v, j) => v <= work[j]);

      if (ok) {
        allocation[i].forEach((v, j) => {
          work[j] += v;
        });

        finish[i] = true;
        sequence.push(i);
        skipped = 0;
      } else {
        skipped++;
      }

      trace.push({
        process: i,
        need: [...need[i]],
        before,
        ok,
        released: ok
          ? [...allocation[i]]
          : Array(available.length).fill(0),
        after: [...work]
      });
    } else {
      skipped++;
    }

    i = (i + 1) % n;
  }

  return {
    safe: sequence.length === n,
    sequence,
    trace,
    work,
    finish
  };
}

// 3. RESOURCE REQUEST ALGORITHM
function evaluateRequest(allocation, maximum, available, p, request) {
  const need = computeNeed(allocation, maximum);

  if (!Number.isInteger(p) || p < 0 || p >= allocation.length) {
    return {
      granted: false,
      reason: "Select a valid process."
    };
  }

  if (request.every(v => v === 0)) {
    return {
      granted: false,
      reason: "Enter at least one unit to request."
    };
  }

  if (request.some((v, j) => v > need[p][j])) {
    return {
      granted: false,
      reason: `Request exceeds P${p}'s remaining Need (${vec(need[p])}).`
    };
  }

  if (request.some((v, j) => v > available[j])) {
    return {
      granted: false,
      reason: `P${p} must wait. Available resources are (${vec(available)}).`
    };
  }

  const newAvailable = available.map(
    (v, j) => v - request[j]
  );

  const newAllocation = allocation.map((row, i) =>
    i === p
      ? row.map((v, j) => v + request[j])
      : [...row]
  );

  const check = runSafety(
    newAllocation,
    computeNeed(newAllocation, maximum),
    newAvailable
  );

  const order = check.sequence
    .map(i => `P${i}`)
    .join(" → ");

  return check.safe
    ? {
        granted: true,
        reason: `The tentative allocation is safe. Safe sequence: ${order}.`,
        allocation: newAllocation,
        available: newAvailable
      }
    : {
        granted: false,
        reason: "The request cannot be granted now because it would leave the system unsafe."
      };
}

// 4. INPUT GENERATION
function clampSize(id, max) {
  const raw = Number($(id).value);

  const v = Math.min(
    max,
    Math.max(1, Number.isFinite(raw) ? Math.trunc(raw) : 1)
  );

  $(id).value = v;
  return v;
}

function cell(id, label) {
  return `<input type="number" min="0" step="1"
    value="0" id="${id}" aria-label="${label}">`;
}

function generateInputs() {
  dims = {
    n: clampSize("n", 10),
    m: clampSize("m", 5)
  };

  pending = null;
  lastAnalysis = null;

  const { n, m } = dims;

  const names = Array.from(
    { length: m },
    (_, j) => resourceName(j)
  );

  const heads = names.map((r, j) =>
    `<th class="${j ? "" : "group"}">${r}</th>`
  ).join("");

  let rows = "";

  for (let i = 0; i < n; i++) {
    rows += `<tr><th scope="row">P${i}</th>`;

    for (const type of ["allocation", "maximum"]) {
      names.forEach((r, j) => {
        rows += `<td class="${j ? "" : "group"}">
          ${cell(`${type}_${i}_${j}`, `${type} P${i} ${r}`)}
        </td>`;
      });
    }

    rows += "</tr>";
  }

  $("inputArea").innerHTML = `
    <table>
      <thead>
        <tr>
          <th rowspan="2">Process</th>
          <th class="group" colspan="${m}">Allocation</th>
          <th class="group" colspan="${m}">Maximum</th>
        </tr>
        <tr>${heads}${heads}</tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <h3>Available Resources</h3>

    <div class="request-inputs">
      ${names.map((r, j) => `
        <label>${r}
          ${cell(`available_${j}`, `Available ${r}`)}
        </label>
      `).join("")}
    </div>
  `;

  $("requestProcess").innerHTML = Array.from(
    { length: n },
    (_, i) => `<option value="${i}">P${i}</option>`
  ).join("");

  $("requestInputs").innerHTML = names.map((r, j) => `
    <label>${r}
      ${cell(`request_${j}`, `Request ${r}`)}
    </label>
  `).join("");

  $("processStat").textContent = n;
  $("resourceStat").textContent = m;

  clearResults();
}

// 5. INPUT VALIDATION
function readValue(id) {
  const el = $(id);
  const value = Number(el.value);

  const valid =
    el.value.trim() !== "" &&
    Number.isSafeInteger(value) &&
    value >= 0;

  el.classList.toggle("invalid", !valid);

  if (!valid) {
    throw Error("Every cell must contain a non-negative whole number.");
  }

  return value;
}

function readState() {
  const { n, m } = dims;

  const row = prefix =>
    Array.from({ length: m }, (_, j) =>
      readValue(`${prefix}_${j}`)
    );

  const matrix = type =>
    Array.from({ length: n }, (_, i) =>
      row(`${type}_${i}`)
    );

  const allocation = matrix("allocation");
  const maximum = matrix("maximum");
  const available = row("available");

  allocation.forEach((r, i) => {
    r.forEach((v, j) => {
      if (v > maximum[i][j]) {
        $(`allocation_${i}_${j}`).classList.add("invalid");

        throw Error(
          `Allocation exceeds Maximum for P${i}, resource ${resourceName(j)}.`
        );
      }
    });
  });

  return {
    allocation,
    maximum,
    available
  };
}

// 6. DISPLAY RESULT
function showBox(id, kind, title, message) {
  const box = $(id);

  box.className = `result-box ${kind}`;
  box.replaceChildren();

  const h = document.createElement("h3");
  const p = document.createElement("p");

  h.textContent = title;
  p.textContent = message;

  box.append(h, p);
}

// 7. CLEAR RESULTS
function clearResults() {
  showBox(
    "resultBox",
    "",
    "Waiting for input",
    "Click Check Safety to analyze the system."
  );

  showBox(
    "requestBox",
    "",
    "No request evaluated",
    "Choose a process and the units it asks for."
  );

  $("sequence").textContent = "Not generated";

  $("needArea").innerHTML =
    '<p class="muted">Shown after the safety check.</p>';

  $("traceBody").innerHTML =
    '<tr><td colspan="7">Run the algorithm to see the trace.</td></tr>';

  $("statusStat").textContent = "--";
  $("statusStat").className = "";

  $("statusHint").textContent = "Awaiting analysis";
  $("finishStat").textContent = "--";
  $("formError").textContent = "";

  $("applyBtn").hidden = true;

  pending = null;
  lastAnalysis = null;
}

// 8. DISPLAY NEED MATRIX
function renderNeed(need, available, allocation) {
  const names = available.map((_, j) => resourceName(j));

  const totals = available.map((v, j) =>
    v + allocation.reduce((sum, row) => sum + row[j], 0)
  );

  $("needArea").innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Process</th>
          ${names.map(r => `<th>${r}</th>`).join("")}
        </tr>
      </thead>

      <tbody>
        ${need.map((r, i) => `
          <tr>
            <th>Need P${i}</th>
            ${r.map(v => `<td>${v}</td>`).join("")}
          </tr>
        `).join("")}

        <tr>
          <th>Total instances</th>
          ${totals.map(v => `<td><b>${v}</b></td>`).join("")}
        </tr>
      </tbody>
    </table>
  `;
}

// 9. EXECUTION TRACE
function renderTrace(trace) {
  $("traceBody").innerHTML = trace.length
    ? trace.map((t, k) => `
      <tr>
        <td>${k + 1}</td>
        <td>P${t.process}</td>
        <td>${vec(t.need)}</td>
        <td>${vec(t.before)}</td>
        <td class="${t.ok ? "pass" : "fail"}">
          ${t.ok ? "Yes" : "No — skip"}
        </td>
        <td>${t.ok ? vec(t.released) : "—"}</td>
        <td>${vec(t.after)}</td>
      </tr>
    `).join("")
    : '<tr><td colspan="7">No comparisons were required.</td></tr>';
}

// 10. CHECK SAFETY
function checkSafety() {
  let state;

  try {
    state = readState();
  } catch (e) {
    $("formError").textContent = e.message;
    return;
  }

  const need = computeNeed(
    state.allocation,
    state.maximum
  );

  const result = runSafety(
    state.allocation,
    need,
    state.available
  );

  const names = result.sequence.map(i => `P${i}`);

  const blocked = need
    .map((_, i) => i)
    .filter(i => !result.sequence.includes(i))
    .map(i => `P${i}`);

  showBox(
    "resultBox",
    result.safe ? "safe" : "unsafe",
    result.safe ? "SAFE STATE" : "UNSAFE STATE",
    result.safe
      ? "All processes can complete in a safe order."
      : `No safe sequence exists. Processes not completed: ${blocked.join(", ")}.`
  );

  $("sequence").innerHTML = result.safe
    ? names.map(p =>
        `<span class="process-chip">${p}</span>`
      ).join('<span aria-hidden="true"> → </span>')
    : `Partial sequence: ${names.join(" → ") || "None"}`;

  $("statusStat").textContent =
    result.safe ? "SAFE" : "UNSAFE";

  $("statusStat").className =
    result.safe ? "pass" : "fail";

  $("statusHint").textContent =
    result.safe
      ? "All processes can finish"
      : "Safety not guaranteed";

  $("finishStat").textContent =
    `${result.sequence.length} / ${state.allocation.length}`;

  renderNeed(
    need,
    state.available,
    state.allocation
  );

  renderTrace(result.trace);

  $("formError").textContent = "";

  lastAnalysis = {
    ...state,
    need,
    result
  };

  pending = null;
  $("applyBtn").hidden = true;
}

// 11. HANDLE RESOURCE REQUEST
function handleRequest() {
  try {
    const state = readState();

    const request = state.available.map(
      (_, j) => readValue(`request_${j}`)
    );

    const p = Number($("requestProcess").value);

    const result = evaluateRequest(
      state.allocation,
      state.maximum,
      state.available,
      p,
      request
    );

    pending = result.granted ? result : null;

    showBox(
      "requestBox",
      result.granted ? "safe" : "unsafe",
      result.granted
        ? "REQUEST CAN BE GRANTED"
        : "REQUEST NOT GRANTED",
      result.reason
    );

    $("applyBtn").hidden = !result.granted;
    $("formError").textContent = "";

  } catch (e) {
    pending = null;

    showBox(
      "requestBox",
      "unsafe",
      "CHECK THE INPUT",
      e.message
    );

    $("applyBtn").hidden = true;
  }
}

// 12. APPLY APPROVED REQUEST
function applyRequest() {
  if (!pending) return;

  pending.allocation.forEach((r, i) => {
    r.forEach((v, j) => {
      $(`allocation_${i}_${j}`).value = v;
    });
  });

  pending.available.forEach((v, j) => {
    $(`available_${j}`).value = v;
  });

  pending = null;

  for (let j = 0; j < dims.m; j++) {
    $(`request_${j}`).value = 0;
  }

  checkSafety();

  showBox(
    "requestBox",
    "safe",
    "REQUEST APPLIED",
    "The approved request has been committed to the matrices."
  );
}

// 13. EXAMPLE DATA
const SAFE = {
  allocation: [
    [0,1,0],
    [2,0,0],
    [3,0,2],
    [2,1,1],
    [0,0,2]
  ],

  maximum: [
    [7,5,3],
    [3,2,2],
    [9,0,2],
    [2,2,2],
    [4,3,3]
  ],

  available: [3,3,2]
};

const UNSAFE = {
  allocation: [
    [0,1,0],
    [2,0,0],
    [3,0,2],
    [2,1,1],
    [0,0,2]
  ],

  maximum: [
    [7,5,3],
    [3,2,2],
    [9,0,2],
    [2,2,2],
    [4,3,3]
  ],

  available: [0,0,0]
};

// 14. LOAD EXAMPLES
function loadPreset(data) {
  $("n").value = data.allocation.length;
  $("m").value = data.available.length;

  generateInputs();

  for (const type of ["allocation", "maximum"]) {
    data[type].forEach((r, i) => {
      r.forEach((v, j) => {
        $(`${type}_${i}_${j}`).value = v;
      });
    });
  }

  data.available.forEach((v, j) => {
    $(`available_${j}`).value = v;
  });

  checkSafety();
}

// 15. RESET
function resetAll() {
  $("n").value = 5;
  $("m").value = 3;

  generateInputs();
}

// 16. EXPORT CSV
function exportCSV() {
  if (!lastAnalysis) {
    $("formError").textContent =
      "Run Check Safety before exporting results.";
    return;
  }

  const {
    allocation,
    maximum,
    available,
    need,
    result
  } = lastAnalysis;

  const rows = [
    ["BankerSim Safety Analysis"],
    ["Processes", allocation.length],
    ["Resource types", available.length],
    [],
    ["Process", "Allocation", "Maximum", "Need"],

    ...allocation.map((r, i) => [
      `P${i}`,
      r.join(" "),
      maximum[i].join(" "),
      need[i].join(" ")
    ]),

    [],
    ["Available", available.join(" ")],
    ["State", result.safe ? "SAFE" : "UNSAFE"],

    [
      "Safe/partial sequence",
      result.sequence.map(i => `P${i}`).join(" -> ")
    ],

    [],
    [
      "Step",
      "Process",
      "Need",
      "Work Before",
      "Need <= Work",
      "Released",
      "Work After"
    ],

    ...result.trace.map((t, i) => [
      i + 1,
      `P${t.process}`,
      vec(t.need),
      vec(t.before),
      t.ok ? "Yes" : "No",
      t.ok ? vec(t.released) : "-",
      vec(t.after)
    ])
  ];

  const csv = rows.map(r =>
    r.map(v =>
      `"${String(v ?? "").replaceAll('"', '""')}"`
    ).join(",")
  ).join("\r\n");

  const blob = new Blob(
    [csv],
    { type: "text/csv;charset=utf-8;" }
  );

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = "bankersim-analysis.csv";
  a.click();

  URL.revokeObjectURL(url);
}

// 17. BUTTON EVENTS
$("generateBtn").addEventListener(
  "click",
  generateInputs
);

$("checkBtn").addEventListener(
  "click",
  checkSafety
);

$("exampleBtn").addEventListener(
  "click",
  () => loadPreset(SAFE)
);

$("unsafeExampleBtn").addEventListener(
  "click",
  () => loadPreset(UNSAFE)
);

$("resetBtn").addEventListener(
  "click",
  resetAll
);

$("clearBtn").addEventListener(
  "click",
  clearResults
);

$("requestBtn").addEventListener(
  "click",
  handleRequest
);

$("applyBtn").addEventListener(
  "click",
  applyRequest
);

$("printBtn").addEventListener(
  "click",
  () => window.print()
);

$("exportBtn").addEventListener(
  "click",
  exportCSV
);

// 18. INPUT CHANGE EVENTS
$("inputArea").addEventListener("input", () => {
  clearResults();
  $("formError").textContent = "";
});

$("requestInputs").addEventListener("input", () => {
  $("applyBtn").hidden = true;
  pending = null;
});

$("requestProcess").addEventListener("change", () => {
  $("applyBtn").hidden = true;
  pending = null;
});

// INITIALIZE APPLICATION
generateInputs();
