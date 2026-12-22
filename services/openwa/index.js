import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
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
const QR_PAGE_TOKEN = process.env.QR_PAGE_TOKEN || "";
const SESSION_ID = process.env.OPENWA_SESSION_ID || "mbg-bot-session";
const DATA_DIR = process.env.OPENWA_DATA_DIR || "./data";
const AUTH_DIR = path.join(DATA_DIR, `baileys-${SESSION_ID}`);
const PORT = Number(process.env.PORT || 8080);

const logger = pino({ level: "silent" });
let latestQrDataUrl = "";
let waStatus = "starting";

function isAuthorized(reqUrl) {
  if (!QR_PAGE_TOKEN) return false;
  const tok = reqUrl.searchParams.get("token") || "";
  if (!tok || tok.length !== QR_PAGE_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(tok), Buffer.from(QR_PAGE_TOKEN));
}

function startQrServer() {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (reqUrl.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, status: waStatus }));
      return;
    }
    if (reqUrl.pathname === "/qr-status" && isAuthorized(reqUrl)) {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify({ status: waStatus, qr: latestQrDataUrl }));
      return;
    }
    if (reqUrl.pathname === "/qr" && isAuthorized(reqUrl)) {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      const tok = encodeURIComponent(reqUrl.searchParams.get("token") || "");
      res.end(
        `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tautkan WhatsApp MBG</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#EEF6F0;font-family:system-ui,sans-serif"><div id="box" style="background:#fff;padding:28px;border-radius:24px;text-align:center;box-shadow:0 20px 44px -22px rgba(17,34,25,.18);max-width:380px;width:90%"><div id="content">${
          waStatus === "open"
            ? `<div style="font-size:20px;color:#15803D;font-weight:700">WhatsApp MBG sudah terhubung.</div><p>Halaman ini bisa ditutup.</p>`
            : latestQrDataUrl
              ? `<img id="qr" src="${latestQrDataUrl}" alt="QR WhatsApp MBG" style="width:320px;height:320px;border-radius:16px;border:1px solid #d4e2d7"/><p style="color:#47554B;font-size:14px">QR hanya berubah bila WhatsApp mengganti kode. Scan dari WhatsApp HP &gt; Perangkat tertaut &gt; Tautkan perangkat.</p>`
              : `<p style="color:#47554B">Menyiapkan QR code...</p>`
        }</div></div><script>let last=${JSON.stringify(latestQrDataUrl)};async function poll(){try{const r=await fetch('/qr-status?token=${tok}',{cache:'no-store'});if(!r.ok)return;const d=await r.json();const c=document.getElementById('content');if(d.status==='open'){c.innerHTML='<div style="font-size:20px;color:#15803D;font-weight:700">WhatsApp MBG sudah terhubung.</div><p>Halaman ini bisa ditutup.</p>';return;}if(d.qr&&d.qr!==last){last=d.qr;const img=document.getElementById('qr');if(img){img.src=d.qr;}else{c.innerHTML='<img id="qr" src="'+d.qr+'" alt="QR WhatsApp MBG" style="width:320px;height:320px;border-radius:16px;border:1px solid #d4e2d7"/><p style="color:#47554B;font-size:14px">QR hanya berubah bila WhatsApp mengganti kode. Scan dari WhatsApp HP &gt; Perangkat tertaut &gt; Tautkan perangkat.</p>';}}}catch(e){}setTimeout(poll,3000);}if(${waStatus !== "open"})setTimeout(poll,3000);</script></body></html>`
      );
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[WA] QR server aktif di port ${PORT}`);
  });
}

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
      waStatus = "qr_ready";
      try {
        latestQrDataUrl = await QRCode.toDataURL(qr, { width: 512, margin: 2 });
        if (process.env.OPENWA_LOG_QR === "1") {
          console.log(`QR_DATA_URL:${latestQrDataUrl}`);
        }
      } catch (err) {
        console.error("[WA] Gagal membuat gambar QR:", err.message);
      }
      console.log("[WA] QR baru siap dipindai.");
    }

    if (connection === "open") {
      waStatus = "open";
      latestQrDataUrl = "";
      console.log(`[WA] Bridge MBG terhubung, meneruskan ke ${BACKEND_URL}/webhook/openwa`);
    } else if (connection === "close") {
      waStatus = "reconnecting";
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

startQrServer();
startBridge().catch((err) => {
  console.error("[WA] Gagal menjalankan bridge:", err);
  process.exit(1);
});
