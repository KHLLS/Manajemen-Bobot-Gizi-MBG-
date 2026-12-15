"""Channel Adapter Pattern decoupling OpenWA / WhatsApp Cloud API / Telegram payloads from LangGraph."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class InboundMessage:
    channel: str
    sender_id: str
    text: str
    media_url: str | None = None
    image_base64: str | None = None
    mime_type: str | None = None
    media_file_id: str | None = None


class WhatsAppAdapter(ABC):
    """Abstract WhatsApp adapter so OpenWA can be swapped to WhatsApp Cloud API without touching agent logic."""

    @abstractmethod
    def parse_webhook(self, payload: dict[str, Any]) -> InboundMessage | None:
        """Normalize incoming webhook JSON into InboundMessage."""

    @abstractmethod
    def format_reply(self, sender_id: str, reply_text: str) -> dict[str, Any]:
        """Format outbound payload for the WhatsApp transport."""


class OpenWAAdapter(WhatsAppAdapter):
    """Adapter for @open-wa/wa-automate webhook payloads."""

    def parse_webhook(self, payload: dict[str, Any]) -> InboundMessage | None:
        sender = str(payload.get("from") or payload.get("sender") or payload.get("chatId") or "").strip()
        raw_body = str(payload.get("body") or "").strip()
        mime = str(payload.get("mimetype") or payload.get("mime_type") or "image/jpeg").strip()
        is_image_media = bool(
            payload.get("isMedia")
            or payload.get("type") == "image"
            or mime.lower().startswith("image/")
        )
        image_b64 = payload.get("imageBase64") or payload.get("image_base64") or payload.get("mediaBase64")
        text = str(payload.get("text") or payload.get("caption") or "").strip()

        if not image_b64 and is_image_media:
            if isinstance(payload.get("data"), str) and len(payload["data"].strip()) > 64:
                image_b64 = payload["data"].strip()
            elif raw_body.startswith("data:image/") or (len(raw_body) > 200 and " " not in raw_body):
                image_b64 = raw_body
        if not text and raw_body and raw_body != image_b64:
            text = raw_body

        if not sender or (not text and not image_b64):
            return None
        media = payload.get("mediaUrl") or payload.get("image_url")
        return InboundMessage(
            channel="openwa",
            sender_id=sender,
            text=text,
            media_url=str(media) if media else None,
            image_base64=str(image_b64) if image_b64 else None,
            mime_type=mime if mime.lower().startswith("image/") else "image/jpeg",
        )

    def format_reply(self, sender_id: str, reply_text: str) -> dict[str, Any]:
        return {
            "channel": "openwa",
            "to": sender_id,
            "text": reply_text,
        }


class TelegramAdapter:
    """Adapter for Telegram Bot API webhook updates."""

    def parse_webhook(self, payload: dict[str, Any]) -> InboundMessage | None:
        message = payload.get("message") or payload.get("edited_message") or {}
        if not isinstance(message, dict):
            return None
        chat = message.get("chat") or {}
        sender = str(chat.get("id") or "").strip()
        text = str(message.get("text") or message.get("caption") or "").strip()
        image_b64 = message.get("image_base64")
        mime_type = str(message.get("mime_type") or "image/jpeg")
        media_file_id: str | None = None

        photos = message.get("photo")
        if isinstance(photos, list) and photos:
            best = photos[-1]
            if isinstance(best, dict) and best.get("file_id"):
                media_file_id = str(best["file_id"])
                mime_type = "image/jpeg"
        else:
            doc = message.get("document")
            if isinstance(doc, dict) and doc.get("file_id"):
                doc_mime = str(doc.get("mime_type") or "").lower()
                if doc_mime.startswith("image/"):
                    media_file_id = str(doc["file_id"])
                    mime_type = doc_mime

        if not sender or (not text and not image_b64 and not media_file_id):
            return None
        return InboundMessage(
            channel="telegram",
            sender_id=sender,
            text=text,
            image_base64=str(image_b64) if image_b64 else None,
            mime_type=mime_type,
            media_file_id=media_file_id,
        )

    def format_reply(self, sender_id: str, reply_text: str) -> dict[str, Any]:
        return {
            "channel": "telegram",
            "method": "sendMessage",
            "chat_id": sender_id,
            "text": reply_text,
        }
