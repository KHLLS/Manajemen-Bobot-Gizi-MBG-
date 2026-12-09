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
        text = str(payload.get("body") or payload.get("text") or payload.get("caption") or "").strip()
        if not sender or not text:
            return None
        media = payload.get("mediaUrl") or payload.get("image_url")
        return InboundMessage(
            channel="openwa",
            sender_id=sender,
            text=text,
            media_url=str(media) if media else None,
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
        if not sender or not text:
            return None
        return InboundMessage(
            channel="telegram",
            sender_id=sender,
            text=text,
        )

    def format_reply(self, sender_id: str, reply_text: str) -> dict[str, Any]:
        return {
            "channel": "telegram",
            "method": "sendMessage",
            "chat_id": sender_id,
            "text": reply_text,
        }
