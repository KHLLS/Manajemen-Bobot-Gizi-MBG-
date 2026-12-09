"""Channel adapter abstractions for OpenWA (WhatsApp) and Telegram."""

from .channels import (
    InboundMessage,
    OpenWAAdapter,
    TelegramAdapter,
    WhatsAppAdapter,
)

__all__ = [
    "InboundMessage",
    "WhatsAppAdapter",
    "OpenWAAdapter",
    "TelegramAdapter",
]
