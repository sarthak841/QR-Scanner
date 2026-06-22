const readerId = "reader";
const startButton = document.querySelector("#startButton");
const stopButton = document.querySelector("#stopButton");
const cameraStatus = document.querySelector("#cameraStatus");
const resultCard = document.querySelector("#resultCard");
const historyList = document.querySelector("#historyList");
const markedCount = document.querySelector("#markedCount");
const duplicateCount = document.querySelector("#duplicateCount");
const failedCount = document.querySelector("#failedCount");

let scanner;
let isScanning = false;
let isSubmitting = false;
let lastScanText = "";
let lastScanAt = 0;
let marked = 0;
let duplicates = 0;
let failed = 0;

startButton.addEventListener("click", startScanner);
stopButton.addEventListener("click", stopScanner);

const qrTokenFromUrl = new URLSearchParams(window.location.search).get("qr_token");
if (qrTokenFromUrl) {
  markPresent(qrTokenFromUrl);
}

async function startScanner() {
  if (isScanning) {
    return;
  }

  if (!window.Html5Qrcode) {
    showResult("error", "Scanner library unavailable", "Check your internet connection and reload this page.");
    return;
  }

  scanner = new Html5Qrcode(readerId);

  try {
    await scanner.start(
      { facingMode: "environment" },
      {
        fps: 10,
        qrbox: { width: 260, height: 260 },
      },
      handleScan
    );

    isScanning = true;
    startButton.disabled = true;
    stopButton.disabled = false;
    cameraStatus.textContent = "Camera on";
    cameraStatus.classList.add("is-on");
  } catch (error) {
    showResult("error", "Could not start camera", error.message);
  }
}

async function stopScanner() {
  if (!scanner || !isScanning) {
    return;
  }

  await scanner.stop();
  scanner.clear();
  isScanning = false;
  startButton.disabled = false;
  stopButton.disabled = true;
  cameraStatus.textContent = "Camera off";
  cameraStatus.classList.remove("is-on");
}

async function handleScan(decodedText) {
  const now = Date.now();

  if (isSubmitting) {
    return;
  }

  if (decodedText === lastScanText && now - lastScanAt < 3000) {
    return;
  }

  lastScanText = decodedText;
  lastScanAt = now;

  await markPresent(decodedText);
}

async function markPresent(qrText) {
  isSubmitting = true;
  showResult("idle", "Checking candidate", "Please wait while attendance is updated.");

  try {
    const response = await fetch("/api/mark-present", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ qrText }),
    });

    const payload = await response.json();

    if (!response.ok || !payload.ok) {
      failed += 1;
      updateStats();
      showResult("error", "Scan failed", payload.message || "Could not mark attendance.");
      addHistory("Failed", payload.qrToken || qrText);
      return;
    }

    if (payload.alreadyPresent) {
      duplicates += 1;
      updateStats();
      showCandidate("warning", payload.message, payload.student);
      addHistory("Already present", payload.student.name);
      return;
    }

    marked += 1;
    updateStats();
    showCandidate("success", payload.message, payload.student);
    addHistory("Marked present", payload.student.name);
  } catch (error) {
    failed += 1;
    updateStats();
    showResult("error", "Network error", error.message);
    addHistory("Failed", qrText);
  } finally {
    window.setTimeout(() => {
      isSubmitting = false;
    }, 900);
  }
}

function showCandidate(type, title, student) {
  resultCard.className = `result-card ${type}`;
  resultCard.innerHTML = `
    <h2>${escapeHTML(title)}</h2>
    <table class="candidate-table">
      <tr><th>Name</th><td>${escapeHTML(student.name)}</td></tr>
      <tr><th>Email</th><td>${escapeHTML(student.email)}</td></tr>
      <tr><th>Admission No.</th><td>${escapeHTML(student.admission_number)}</td></tr>
      <tr><th>Day</th><td>${escapeHTML(student.day || "-")}</td></tr>
      <tr><th>Slot</th><td>${escapeHTML(student.slot || "-")}</td></tr>
      <tr><th>Room</th><td>${escapeHTML(student.room || "-")}</td></tr>
      <tr><th>Marked At</th><td>${formatTime(student.present_marked_at)}</td></tr>
    </table>
  `;
}

function showResult(type, title, message) {
  resultCard.className = `result-card ${type}`;
  resultCard.innerHTML = `
    <h2>${escapeHTML(title)}</h2>
    <p>${escapeHTML(message)}</p>
  `;
}

function addHistory(status, value) {
  const item = document.createElement("li");
  item.textContent = `${new Date().toLocaleTimeString()} - ${status}: ${value}`;
  historyList.prepend(item);

  while (historyList.children.length > 10) {
    historyList.lastElementChild.remove();
  }
}

function updateStats() {
  markedCount.textContent = marked;
  duplicateCount.textContent = duplicates;
  failedCount.textContent = failed;
}

function formatTime(value) {
  if (!value) {
    return "-";
  }

  return new Date(value).toLocaleString();
}

function escapeHTML(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
