import fs from "node:fs";
import path from "node:path";
import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";

const BACKEND_URL = (process.env.BACKEND_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const WEBHOOK_SECRET = process.env.OPENWA_WEBHOOK_SECRET || "";
const SESSION_ID = process.env.OPENWA_SESSION_ID || "mbg-bot-session";
const DATA_DIR = process.env.OPENWA_DATA_DIR || "./data";
const AUTH_DIR = path.join(DATA_DIR, `baileys-${SESSION_ID}`);

const logger = pino({ level: "silent" });

async function forwardToBackend({ from, body, mimetype, imageBase64 = null }) {
  const payload = {
    from,
    body: body || "",
    isGroupMsg: false,
    mimetype: mimetype || "image/jpeg",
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

function extractText(msg) {
  const m = msg?.message;
  if (!m) return "";
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.documentMessage?.caption ||
    ""
  ).trim();
}

async function startBridge() {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger,
    printQRInTerminal: false,
    browser: ["MBG Nutrition", "Chrome", "1.0.0"],
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      if (process.env.OPENWA_LOG_QR === "1") {
        try {
          const dataUrl = await QRCode.toDataURL(qr, { width: 512, margin: 2 });
          console.log(`QR_DATA_URL:${dataUrl}`);
        } catch (err) {
          console.error("[WA] Gagal membuat gambar QR:", err.message);
        }
      }
      console.log("[WA] QR baru siap dipindai.");
    }

    if (connection === "open") {
      console.log(`[WA] Bridge MBG terhubung, meneruskan ke ${BACKEND_URL}/webhook/openwa`);
    } else if (connection === "close") {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;
      console.log(`[WA] Koneksi tertutup (status=${statusCode}, loggedOut=${loggedOut})`);
      if (!loggedOut) {
        setTimeout(() => {
          startBridge().catch((err) => console.error("[WA] Reconnect gagal:", err.message));
        }, 3000);
      } else {
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        setTimeout(() => {
          startBridge().catch((err) => console.error("[WA] Restart setelah logout gagal:", err.message));
        }, 2000);
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      if (!msg?.message || msg.key?.fromMe) continue;
      const jid = msg.key?.remoteJid || "";
      if (!jid || jid.endsWith("@g.us") || jid === "status@broadcast") continue;

      const text = extractText(msg);
      const imgMsg = msg.message.imageMessage;
      const isImage = Boolean(imgMsg);
      if (!text && !isImage) continue;

      try {
        let imageBase64 = null;
        const mimetype = imgMsg?.mimetype || "image/jpeg";
        if (isImage) {
          const buf = await downloadMediaMessage(
            msg,
            "buffer",
            {},
            { logger, reuploadRequest: sock.updateMediaMessage }
          );
          imageBase64 = `data:${mimetype};base64,${buf.toString("base64")}`;
        }

        const reply = await forwardToBackend({
          from: jid,
          body: text,
          mimetype,
          imageBase64,
        });
        if (reply && reply.text) {
          await sock.sendMessage(jid, { text: reply.text });
        }
      } catch (err) {
        console.error("[WA] Gagal memproses pesan:", err.message);
        await sock.sendMessage(jid, {
          text: "Maaf, layanan MBG sedang sibuk. Coba kirim pesan Anda beberapa saat lagi.",
        });
      }
    }
  });
}

startBridge().catch((err) => {
  console.error("[WA] Gagal menjalankan bridge:", err);
  process.exit(1);
});
