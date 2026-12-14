import json
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models import (
    AuditLog,
    CustodyEvent,
    CustodyTransfer,
    Organisation,
    Product,
    ProductScan,
    ProductSignature,
    SecurityAlert,
    SigningKey,
    SimulatorResult,
    User,
)
from app.security.auth import hash_password
from app.security.crypto import (
    build_product_canonical_payload,
    compute_event_hash,
    generate_ed25519_keypair,
    sign_payload,
)


def seed_database(db: Session, force_reset: bool = False) -> None:
    if force_reset:
        db.query(SimulatorResult).delete()
        db.query(AuditLog).delete()
        db.query(SecurityAlert).delete()
        db.query(ProductScan).delete()
        db.query(CustodyEvent).delete()
        db.query(CustodyTransfer).delete()
        db.query(ProductSignature).delete()
        db.query(Product).delete()
        db.query(User).delete()
        db.query(SigningKey).delete()
        db.query(Organisation).delete()
        db.commit()

    if db.query(Organisation).count() > 0:
        return

    now = datetime.now(timezone.utc)

    org_specs = [
        ("MFG-BHARATBIO", "BharatBio Pharma Manufacturing", "MANUFACTURER", "Hyderabad, Telangana"),
        ("DST-AAROGYA", "Aarogya MedLine Distribution", "DISTRIBUTOR", "Mumbai, Maharashtra"),
        ("TRN-BLUEDART", "BlueDart ColdChain Logistics", "TRANSPORTER", "Bengaluru, Karnataka"),
        ("RTL-APOLLO", "Apollo CityCare Pharmacy", "RETAILER", "New Delhi, Delhi"),
        ("ADM-PROOFCHAIN", "ProofChain India SecOps", "ADMIN", "Chennai, Tamil Nadu"),
    ]

    orgs = {}
    for code, name, role, loc in org_specs:
        priv_b64, pub_b64, key_id = generate_ed25519_keypair()
        org = Organisation(
            org_code=code,
            name=name,
            role=role,
            location=loc,
            public_key_b64=pub_b64,
            private_key_b64=priv_b64,
            key_id=key_id,
            is_authorised=True,
        )
        db.add(org)
        db.flush()
        db.add(
            SigningKey(
                key_id=key_id,
                organisation_id=org.id,
                algorithm="Ed25519",
                public_key_b64=pub_b64,
                private_key_b64=priv_b64,
                status="ACTIVE",
            )
        )
        orgs[role] = org

    demo_pw_hash = hash_password("ProofChain@2026")
    user_specs = [
        ("manufacturer@proofchain.demo", "Dr. Ananya Rao", "MANUFACTURER"),
        ("distributor@proofchain.demo", "Vikram Deshmukh", "DISTRIBUTOR"),
        ("transporter@proofchain.demo", "Karthik Nair", "TRANSPORTER"),
        ("retailer@proofchain.demo", "Priya Sharma", "RETAILER"),
        ("admin@proofchain.demo", "Arjun Menon (SecOps)", "ADMIN"),
    ]
    users = {}
    for email, full_name, role in user_specs:
        u = User(
            email=email,
            password_hash=demo_pw_hash,
            full_name=full_name,
            role=role,
            organisation_id=orgs[role].id,
            is_active=True,
        )
        db.add(u)
        db.flush()
        users[role] = u

    mfg = orgs["MANUFACTURER"]
    dst = orgs["DISTRIBUTOR"]
    trn = orgs["TRANSPORTER"]
    rtl = orgs["RETAILER"]

    def create_seeded_product(
        pid: str,
        name: str,
        batch: str,
        category: str,
        mfg_date: str,
        exp_date: str,
        desc: str,
        status: str,
        custodian: Organisation,
        created_offset_days: int,
    ) -> Product:
        c_time = now - timedelta(days=created_offset_days)
        canonical = build_product_canonical_payload(
            product_id=pid,
            name=name,
            batch_number=batch,
            category=category,
            manufacturer_org_code=mfg.org_code,
            manufacturing_date=mfg_date,
            expiry_date=exp_date,
        )
        sig = sign_payload(mfg.private_key_b64, canonical)
        p = Product(
            product_id=pid,
            name=name,
            batch_number=batch,
            category=category,
            manufacturer_id=mfg.id,
            manufacturing_date=mfg_date,
            expiry_date=exp_date,
            description=desc,
            status=status,
            current_custodian_id=custodian.id,
            created_at=c_time,
        )
        db.add(p)
        db.flush()
        db.add(
            ProductSignature(
                product_id=pid,
                canonical_payload=canonical,
                signature_b64=sig,
                public_key_id=mfg.key_id,
                algorithm="Ed25519",
                created_at=c_time,
            )
        )
        return p

    def add_genesis_event(pid: str, batch: str, days_ago: int) -> str:
        t0 = now - timedelta(days=days_ago)
        ev0_id = f"EVT-{uuid.uuid4().hex[:10].upper()}"
        notes = f"Registered batch {batch} at Genome Valley, Hyderabad"
        ev0_hash = compute_event_hash(ev0_id, pid, mfg.org_code, "PRODUCT_REGISTERED", t0.isoformat(), "GENESIS", notes)
        db.add(
            CustodyEvent(
                event_id=ev0_id,
                product_id=pid,
                actor_org_id=mfg.id,
                from_org_id=None,
                to_org_id=mfg.id,
                event_type="PRODUCT_REGISTERED",
                location=mfg.location,
                timestamp=t0,
                previous_event_hash="GENESIS",
                event_hash=ev0_hash,
                signature_b64=sign_payload(mfg.private_key_b64, ev0_hash),
                notes=notes,
            )
        )
        return ev0_hash

    # 1. MED-0901: Dolo-650 Paracetamol IP (Complete India Journey: Hyderabad -> Mumbai -> Bengaluru -> New Delhi)
    create_seeded_product(
        "MED-0901",
        "Dolo-650 Paracetamol IP",
        "BT-IN-2026-01",
        "Analgesics",
        "2026-11-01",
        "2028-11-01",
        "CDSCO-compliant antipyretic 650mg tablet strip (15 tabs), Schedule H.",
        "DELIVERED",
        rtl,
        created_offset_days=6,
    )

    journey = [
        (mfg, None, mfg, "PRODUCT_REGISTERED", mfg.location, 6, "Batch BT-IN-2026-01 registered at Genome Valley, Hyderabad."),
        (dst, mfg, dst, "CUSTODY_ACCEPTED_DISTRIBUTOR", dst.location, 5, "Received at Bhiwandi Pharma Hub, Mumbai; GST & e-Way bill verified."),
        (trn, dst, trn, "CUSTODY_ACCEPTED_TRANSPORTER", trn.location, 3, "Dispatched via BlueDart ColdChain Express from Bengaluru hub."),
        (rtl, trn, rtl, "CUSTODY_ACCEPTED_RETAILER", rtl.location, 1, "Delivered and verified at Apollo CityCare Pharmacy, New Delhi."),
    ]
    prev_hash = "GENESIS"
    for actor, frm, to, ev_type, loc, days_ago, notes in journey:
        ev_time = now - timedelta(days=days_ago)
        ev_id = f"EVT-{uuid.uuid4().hex[:10].upper()}"
        ev_hash = compute_event_hash(
            event_id=ev_id,
            product_id="MED-0901",
            actor_org_code=actor.org_code,
            event_type=ev_type,
            timestamp_iso=ev_time.isoformat(),
            previous_event_hash=prev_hash,
            notes=notes,
        )
        ev_sig = sign_payload(actor.private_key_b64, ev_hash)
        db.add(
            CustodyEvent(
                event_id=ev_id,
                product_id="MED-0901",
                actor_org_id=actor.id,
                from_org_id=frm.id if frm else None,
                to_org_id=to.id,
                event_type=ev_type,
                location=loc,
                timestamp=ev_time,
                previous_event_hash=prev_hash,
                event_hash=ev_hash,
                signature_b64=ev_sig,
                notes=notes,
            )
        )
        if frm is not None:
            db.add(
                CustodyTransfer(
                    transfer_id=f"TRF-{uuid.uuid4().hex[:8].upper()}",
                    event_id=f"EVT-{uuid.uuid4().hex[:10].upper()}",
                    product_id="MED-0901",
                    sender_org_id=frm.id,
                    recipient_org_id=to.id,
                    event_type="CUSTODY_TRANSFER",
                    status="ACCEPTED",
                    signature_b64=ev_sig,
                    previous_event_hash=prev_hash,
                    notes=notes,
                    created_at=ev_time - timedelta(hours=2),
                    resolved_at=ev_time,
                )
            )
        prev_hash = ev_hash

    # 2. MED-0902: Covishield ColdVax Vial (At Mumbai Distributor with pending transfer to Bengaluru Transporter)
    create_seeded_product(
        "MED-0902",
        "Covishield ColdVax Vial",
        "BT-IN-2026-02",
        "Vaccines & Biologics",
        "2026-11-15",
        "2028-11-15",
        "2-8C cold-chain multi-dose recombinant vaccine vial (5mL).",
        "IN_TRANSIT",
        dst,
        created_offset_days=4,
    )
    ev0_hash_902 = add_genesis_event("MED-0902", "BT-IN-2026-02", 4)
    t1_902 = now - timedelta(days=2)
    ev1_id_902 = f"EVT-{uuid.uuid4().hex[:10].upper()}"
    ev1_hash_902 = compute_event_hash(ev1_id_902, "MED-0902", dst.org_code, "CUSTODY_ACCEPTED_DISTRIBUTOR", t1_902.isoformat(), ev0_hash_902, "Accepted at Aarogya MedLine Mumbai")
    ev1_sig_902 = sign_payload(dst.private_key_b64, ev1_hash_902)
    db.add(
        CustodyEvent(
            event_id=ev1_id_902,
            product_id="MED-0902",
            actor_org_id=dst.id,
            from_org_id=mfg.id,
            to_org_id=dst.id,
            event_type="CUSTODY_ACCEPTED_DISTRIBUTOR",
            location=dst.location,
            timestamp=t1_902,
            previous_event_hash=ev0_hash_902,
            event_hash=ev1_hash_902,
            signature_b64=ev1_sig_902,
            notes="Accepted at Aarogya MedLine Mumbai",
        )
    )
    db.add(
        CustodyTransfer(
            transfer_id=f"TRF-{uuid.uuid4().hex[:8].upper()}",
            event_id=f"EVT-{uuid.uuid4().hex[:10].upper()}",
            product_id="MED-0902",
            sender_org_id=mfg.id,
            recipient_org_id=dst.id,
            event_type="CUSTODY_TRANSFER",
            status="ACCEPTED",
            signature_b64=ev1_sig_902,
            previous_event_hash=ev0_hash_902,
            notes="Hyderabad to Mumbai linehaul",
            created_at=t1_902 - timedelta(hours=3),
            resolved_at=t1_902,
        )
    )
    db.add(
        CustodyTransfer(
            transfer_id=f"TRF-{uuid.uuid4().hex[:8].upper()}",
            event_id=f"EVT-{uuid.uuid4().hex[:10].upper()}",
            product_id="MED-0902",
            sender_org_id=dst.id,
            recipient_org_id=trn.id,
            event_type="CUSTODY_TRANSFER",
            status="PENDING",
            signature_b64=sign_payload(dst.private_key_b64, "MED-0902-PENDING"),
            previous_event_hash=ev1_hash_902,
            notes="Awaiting BlueDart ColdChain pickup for Bengaluru",
            created_at=now - timedelta(hours=5),
        )
    )

    # 3. MED-0903: AzithroShield 500mg IP (Registered at Hyderabad Manufacturer)
    create_seeded_product(
        "MED-0903",
        "AzithroShield 500mg IP",
        "BT-IN-2026-03",
        "Antibiotics",
        "2026-12-01",
        "2028-12-01",
        "Macrolide antibiotic 500mg film-coated tablets (5-pack).",
        "REGISTERED",
        mfg,
        created_offset_days=2,
    )
    add_genesis_event("MED-0903", "BT-IN-2026-03", 2)

    # 4. MED-0904: GlucoCare Insulin Pen 100IU (At Bengaluru Transporter with pending transfer to Delhi Retailer)
    create_seeded_product(
        "MED-0904",
        "GlucoCare Insulin Pen 100IU",
        "BT-IN-2026-04",
        "Diabetes Care",
        "2026-11-20",
        "2027-11-20",
        "Pre-filled recombinant human insulin pen 100IU/mL.",
        "IN_TRANSIT",
        trn,
        created_offset_days=3,
    )
    ev0_904 = add_genesis_event("MED-0904", "BT-IN-2026-04", 3)
    t1_904 = now - timedelta(days=2)
    ev1_id_904 = f"EVT-{uuid.uuid4().hex[:10].upper()}"
    ev1_hash_904 = compute_event_hash(ev1_id_904, "MED-0904", dst.org_code, "CUSTODY_ACCEPTED_DISTRIBUTOR", t1_904.isoformat(), ev0_904, "Accepted at Mumbai Hub")
    ev1_sig_904 = sign_payload(dst.private_key_b64, ev1_hash_904)
    db.add(CustodyEvent(event_id=ev1_id_904, product_id="MED-0904", actor_org_id=dst.id, from_org_id=mfg.id, to_org_id=dst.id, event_type="CUSTODY_ACCEPTED_DISTRIBUTOR", location=dst.location, timestamp=t1_904, previous_event_hash=ev0_904, event_hash=ev1_hash_904, signature_b64=ev1_sig_904, notes="Accepted at Mumbai Hub"))
    t2_904 = now - timedelta(days=1)
    ev2_id_904 = f"EVT-{uuid.uuid4().hex[:10].upper()}"
    ev2_hash_904 = compute_event_hash(ev2_id_904, "MED-0904", trn.org_code, "CUSTODY_ACCEPTED_TRANSPORTER", t2_904.isoformat(), ev1_hash_904, "Loaded on BlueDart ColdChain")
    ev2_sig_904 = sign_payload(trn.private_key_b64, ev2_hash_904)
    db.add(CustodyEvent(event_id=ev2_id_904, product_id="MED-0904", actor_org_id=trn.id, from_org_id=dst.id, to_org_id=trn.id, event_type="CUSTODY_ACCEPTED_TRANSPORTER", location=trn.location, timestamp=t2_904, previous_event_hash=ev1_hash_904, event_hash=ev2_hash_904, signature_b64=ev2_sig_904, notes="Loaded on BlueDart ColdChain"))
    db.add(CustodyTransfer(transfer_id=f"TRF-{uuid.uuid4().hex[:8].upper()}", event_id=f"EVT-{uuid.uuid4().hex[:10].upper()}", product_id="MED-0904", sender_org_id=trn.id, recipient_org_id=rtl.id, event_type="CUSTODY_TRANSFER", status="PENDING", signature_b64=sign_payload(trn.private_key_b64, "MED-0904-PENDING"), previous_event_hash=ev2_hash_904, notes="Out for delivery to Apollo CityCare New Delhi", created_at=now - timedelta(hours=3)))

    # 5. MED-0905: CardioSafe Atorva 20mg IP (Registered at Hyderabad Manufacturer)
    create_seeded_product(
        "MED-0905",
        "CardioSafe Atorva 20mg IP",
        "BT-IN-2026-05",
        "Cardiovascular",
        "2026-12-05",
        "2028-12-05",
        "Atorvastatin 20mg IP lipid-lowering tablets.",
        "REGISTERED",
        mfg,
        created_offset_days=1,
    )
    add_genesis_event("MED-0905", "BT-IN-2026-05", 1)

    # Sample India Scans
    db.add(
        ProductScan(
            scan_id=f"SCN-{uuid.uuid4().hex[:8].upper()}",
            product_id="MED-0901",
            scanned_by_user_id=users["RETAILER"].id,
            scanner_org_id=rtl.id,
            location="Apollo CityCare, Connaught Place, New Delhi",
            latitude=28.6139,
            longitude=77.2090,
            timestamp=now - timedelta(hours=18),
            verification_result="VERIFIED",
            details="VERIFIED: Ed25519 signature valid and custody chain intact.",
        )
    )

    # Sample India Security Alerts
    db.add(
        SecurityAlert(
            alert_id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
            product_id="MED-0901",
            threat_category="DUPLICATE_SCAN",
            severity="MEDIUM",
            timestamp=now - timedelta(days=2),
            reason="Routine double-scan at Bengaluru Nelamangala Hub checkpoint within 45 seconds.",
            recommended_action="Confirm single-handler barcode rescan.",
            status="RESOLVED",
            resolution_note="Verified with BlueDart hub supervisor; handheld scanner double-triggered.",
            resolved_by_user_id=users["ADMIN"].id,
            resolved_at=now - timedelta(days=1, hours=20),
        )
    )
    db.add(
        SecurityAlert(
            alert_id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
            product_id="MED-9999",
            threat_category="UNKNOWN_PRODUCT",
            severity="HIGH",
            timestamp=now - timedelta(hours=6),
            reason="Verification attempted for unregistered product ID 'MED-9999' at Pune Local Medical Store, Maharashtra.",
            recommended_action="Block item from intake and escalate to CDSCO counterfeit vigilance team.",
            status="OPEN",
        )
    )

    db.commit()
