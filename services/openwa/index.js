const wa = require("@open-wa/wa-automate");

const BACKEND_URL = (process.env.BACKEND_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const WEBHOOK_SECRET = process.env.OPENWA_WEBHOOK_SECRET || "";
const SESSION_ID = process.env.OPENWA_SESSION_ID || "mbg-bot-session";

async function forwardToBackend(message) {
  const payload = {
    from: message.from,
    body: message.body || message.caption || "",
    isGroupMsg: Boolean(message.isGroupMsg),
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
  const client = await wa.create({
    sessionId: SESSION_ID,
    multiDevice: true,
    qrTimeout: 0,
    authTimeout: 60,
    headless: true,
    useChrome: true,
  });

  console.log(`[OpenWA] Bridge MBG aktif, meneruskan ke ${BACKEND_URL}/webhook/openwa`);

  client.onMessage(async (message) => {
    if (message.isGroupMsg) return;
    if (!message.body && !message.caption) return;

    try {
      const reply = await forwardToBackend(message);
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
