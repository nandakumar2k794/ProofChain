import base64
import hashlib
import io
import json
from typing import Any, Dict, Tuple

import qrcode
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)


def generate_ed25519_keypair() -> Tuple[str, str, str]:
    """Generate an Ed25519 key pair and return (private_b64, public_b64, key_id)."""
    private_key = Ed25519PrivateKey.generate()
    public_key = private_key.public_key()

    priv_bytes = private_key.private_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PrivateFormat.Raw,
        encryption_algorithm=serialization.NoEncryption(),
    )
    pub_bytes = public_key.public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )

    priv_b64 = base64.b64encode(priv_bytes).decode("utf-8")
    pub_b64 = base64.b64encode(pub_bytes).decode("utf-8")
    key_id = "KEY-" + hashlib.sha256(pub_bytes).hexdigest()[:12].upper()
    return priv_b64, pub_b64, key_id


def build_product_canonical_payload(
    product_id: str,
    name: str,
    batch_number: str,
    category: str,
    manufacturer_org_code: str,
    manufacturing_date: str,
    expiry_date: str,
) -> str:
    """Construct deterministic canonical JSON payload for product identity signing."""
    payload: Dict[str, Any] = {
        "batch_number": batch_number,
        "category": category,
        "expiry_date": expiry_date,
        "manufacturer_id": manufacturer_org_code,
        "manufacturing_date": manufacturing_date,
        "name": name,
        "product_id": product_id,
    }
    return json.dumps(payload, sort_keys=True, separators=(",", ":"))


def sign_payload(private_key_b64: str, payload_str: str) -> str:
    """Sign a UTF-8 string payload with an Ed25519 private key."""
    priv_bytes = base64.b64decode(private_key_b64.encode("utf-8"))
    private_key = Ed25519PrivateKey.from_private_bytes(priv_bytes)
    signature = private_key.sign(payload_str.encode("utf-8"))
    return base64.b64encode(signature).decode("utf-8")


def verify_signature(public_key_b64: str, payload_str: str, signature_b64: str) -> bool:
    """Verify an Ed25519 signature against a UTF-8 string payload."""
    try:
        pub_bytes = base64.b64decode(public_key_b64.encode("utf-8"))
        sig_bytes = base64.b64decode(signature_b64.encode("utf-8"))
        public_key = Ed25519PublicKey.from_public_bytes(pub_bytes)
        public_key.verify(sig_bytes, payload_str.encode("utf-8"))
        return True
    except (InvalidSignature, ValueError, TypeError):
        return False


def compute_event_hash(
    event_id: str,
    product_id: str,
    actor_org_code: str,
    event_type: str,
    timestamp_iso: str,
    previous_event_hash: str,
    notes: str = "",
) -> str:
    """Compute SHA-256 hash linking this custody event to the previous event."""
    data = json.dumps(
        {
            "actor": actor_org_code,
            "event_id": event_id,
            "event_type": event_type,
            "notes": notes,
            "previous_event_hash": previous_event_hash,
            "product_id": product_id,
            "timestamp": timestamp_iso,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def generate_qr_code_base64(qr_data: str) -> str:
    """Generate a PNG QR code encoded as a base64 data URI."""
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=8,
        border=3,
    )
    qr.add_data(qr_data)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0F172A", back_color="white")
    buffer = io.BytesIO()
    img.save(buffer, format="PNG")
    b64 = base64.b64encode(buffer.getvalue()).decode("utf-8")
    return f"data:image/png;base64,{b64}"
