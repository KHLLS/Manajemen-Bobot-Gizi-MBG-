const fs = require("node:fs");
const wa = require("@open-wa/wa-automate");

const BACKEND_URL = (process.env.BACKEND_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const WEBHOOK_SECRET = process.env.OPENWA_WEBHOOK_SECRET || "";
const SESSION_ID = process.env.OPENWA_SESSION_ID || "mbg-bot-session";
const DATA_DIR = process.env.OPENWA_DATA_DIR || "./data";
const CHROME_BIN = process.env.CHROME_BIN || undefined;

async function forwardToBackend(message, imageBase64 = null) {
  const payload = {
    from: message.from,
    body: message.body || message.caption || "",
    isGroupMsg: Boolean(message.isGroupMsg),
    mimetype: message.mimetype || "image/jpeg",
    ...(imageBase64 ? { imageBase64 } : {}),
  };

  const headers = { "Content-Type": "application/json" };
  if (WEBHOOK_SECRET) {
    headers["X-OpenWA-Secret"] = WEBHOOK_SECRET;
  }

  const res = await fetch(`${BACKEND_URL}/webhook/openwa`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Backend webhook status ${res.status}`);
  }
  return res.json();
}

async function startBridge() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const client = await wa.create({
    sessionId: SESSION_ID,
    sessionDataPath: DATA_DIR,
    multiDevice: true,
    qrTimeout: 0,
    authTimeout: 60,
    headless: true,
    useChrome: true,
    ...(CHROME_BIN ? { executablePath: CHROME_BIN } : {}),
    chromiumArgs: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
    ],
  });

  console.log(`[OpenWA] Bridge MBG aktif, meneruskan ke ${BACKEND_URL}/webhook/openwa`);

  client.onMessage(async (message) => {
    if (message.isGroupMsg) return;
    const isImage = message.type === "image" || String(message.mimetype || "").startsWith("image/");
    if (!message.body && !message.caption && !isImage) return;

    try {
      let imageBase64 = null;
      if (isImage) {
        const mediaDataUrl = await wa.decryptMedia(message);
        imageBase64 = typeof mediaDataUrl === "string" ? mediaDataUrl : null;
      }
      const reply = await forwardToBackend(message, imageBase64);
      if (reply && reply.text) {
        await client.sendText(message.from, reply.text);
      }
    } catch (err) {
      console.error("[OpenWA] Gagal memproses pesan:", err.message);
      await client.sendText(
        message.from,
        "Maaf, layanan MBG sedang sibuk. Coba kirim pesan Anda beberapa saat lagi."
      );
    }
  });
}

startBridge().catch((err) => {
  console.error("[OpenWA] Gagal menjalankan bridge:", err);
  process.exit(1);
});
