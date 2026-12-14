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
        ("MFG-APEX", "Apex BioPharma Manufacturing", "MANUFACTURER", "Basel, Switzerland"),
        ("DST-MEDLINE", "MedLine Global Distribution", "DISTRIBUTOR", "Frankfurt, Germany"),
        ("TRN-COLDCHAIN", "ColdChain Express Logistics", "TRANSPORTER", "Rotterdam, Netherlands"),
        ("RTL-CITYCARE", "CityCare Pharmacy Group", "RETAILER", "London, United Kingdom"),
        ("ADM-PROOFCHAIN", "ProofChain Security Operations", "ADMIN", "Security Operations Center"),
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
        ("manufacturer@proofchain.demo", "Dr. Elena Vance", "MANUFACTURER"),
        ("distributor@proofchain.demo", "Marcus Weber", "DISTRIBUTOR"),
        ("transporter@proofchain.demo", "Soren Lindqvist", "TRANSPORTER"),
        ("retailer@proofchain.demo", "Claire Bennett", "RETAILER"),
        ("admin@proofchain.demo", "Alex Mercer (SecOps)", "ADMIN"),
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

    # 1. MED-0901: Completed full journey (MFG -> DST -> TRN -> RTL)
    create_seeded_product(
        "MED-0901",
        "AmoxiShield 500mg Capsules",
        "BT-2026-01",
        "Antibiotics",
        "2026-11-01",
        "2028-11-01",
        "Broad-spectrum beta-lactam antibiotic blister pack (24 capsules).",
        "DELIVERED",
        rtl,
        created_offset_days=6,
    )

    journey = [
        (mfg, None, mfg, "PRODUCT_REGISTERED", mfg.location, 6, "Batch BT-2026-01 registered and Ed25519 signed."),
        (dst, mfg, dst, "CUSTODY_ACCEPTED_DISTRIBUTOR", dst.location, 5, "Received at Frankfurt distribution hub; seal intact."),
        (trn, dst, trn, "CUSTODY_ACCEPTED_TRANSPORTER", trn.location, 3, "Loaded onto temperature-controlled vehicle (2-8C)."),
        (rtl, trn, rtl, "CUSTODY_ACCEPTED_RETAILER", rtl.location, 1, "Delivered and verified at CityCare Pharmacy London."),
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

    # 2. MED-0902: In-transit at Distributor with pending transfer to Transporter
    create_seeded_product(
        "MED-0902",
        "CardioStat 20mg Tablets",
        "BT-2026-02",
        "Cardiovascular",
        "2026-11-15",
        "2028-11-15",
        "Lipid-lowering statin formulation, tamper-evident carton.",
        "IN_TRANSIT",
        dst,
        created_offset_days=4,
    )
    t0 = now - timedelta(days=4)
    ev0_id = f"EVT-{uuid.uuid4().hex[:10].upper()}"
    ev0_hash = compute_event_hash(ev0_id, "MED-0902", mfg.org_code, "PRODUCT_REGISTERED", t0.isoformat(), "GENESIS", "Registered batch BT-2026-02")
    db.add(
        CustodyEvent(
            event_id=ev0_id,
            product_id="MED-0902",
            actor_org_id=mfg.id,
            from_org_id=None,
            to_org_id=mfg.id,
            event_type="PRODUCT_REGISTERED",
            location=mfg.location,
            timestamp=t0,
            previous_event_hash="GENESIS",
            event_hash=ev0_hash,
            signature_b64=sign_payload(mfg.private_key_b64, ev0_hash),
            notes="Registered batch BT-2026-02",
        )
    )
    t1 = now - timedelta(days=2)
    ev1_id = f"EVT-{uuid.uuid4().hex[:10].upper()}"
    ev1_hash = compute_event_hash(ev1_id, "MED-0902", dst.org_code, "CUSTODY_ACCEPTED_DISTRIBUTOR", t1.isoformat(), ev0_hash, "Accepted at MedLine Frankfurt")
    ev1_sig = sign_payload(dst.private_key_b64, ev1_hash)
    db.add(
        CustodyEvent(
            event_id=ev1_id,
            product_id="MED-0902",
            actor_org_id=dst.id,
            from_org_id=mfg.id,
            to_org_id=dst.id,
            event_type="CUSTODY_ACCEPTED_DISTRIBUTOR",
            location=dst.location,
            timestamp=t1,
            previous_event_hash=ev0_hash,
            event_hash=ev1_hash,
            signature_b64=ev1_sig,
            notes="Accepted at MedLine Frankfurt",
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
            signature_b64=ev1_sig,
            previous_event_hash=ev0_hash,
            notes="Manufacturer dispatch to distributor",
            created_at=t1 - timedelta(hours=3),
            resolved_at=t1,
        )
    )
    # Pending transfer to Transporter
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
            previous_event_hash=ev1_hash,
            notes="Awaiting ColdChain Express pickup",
            created_at=now - timedelta(hours=5),
        )
    )

    # 3. MED-0903: Registered at Manufacturer
    create_seeded_product(
        "MED-0903",
        "VaxCold Insulin Pen",
        "BT-2026-03",
        "Biologics",
        "2026-12-01",
        "2027-12-01",
        "Cold-chain recombinant insulin pre-filled pen (3mL).",
        "REGISTERED",
        mfg,
        created_offset_days=1,
    )
    t2 = now - timedelta(days=1)
    ev2_id = f"EVT-{uuid.uuid4().hex[:10].upper()}"
    ev2_hash = compute_event_hash(ev2_id, "MED-0903", mfg.org_code, "PRODUCT_REGISTERED", t2.isoformat(), "GENESIS", "Registered batch BT-2026-03")
    db.add(
        CustodyEvent(
            event_id=ev2_id,
            product_id="MED-0903",
            actor_org_id=mfg.id,
            from_org_id=None,
            to_org_id=mfg.id,
            event_type="PRODUCT_REGISTERED",
            location=mfg.location,
            timestamp=t2,
            previous_event_hash="GENESIS",
            event_hash=ev2_hash,
            signature_b64=sign_payload(mfg.private_key_b64, ev2_hash),
            notes="Registered batch BT-2026-03",
        )
    )

    # Sample Scans
    db.add(
        ProductScan(
            scan_id=f"SCN-{uuid.uuid4().hex[:8].upper()}",
            product_id="MED-0901",
            scanned_by_user_id=users["RETAILER"].id,
            scanner_org_id=rtl.id,
            location="London, United Kingdom",
            latitude=51.5074,
            longitude=-0.1278,
            timestamp=now - timedelta(hours=18),
            verification_result="VERIFIED",
            details="VERIFIED: Ed25519 signature valid and custody chain intact.",
        )
    )

    # Sample Security Alerts
    db.add(
        SecurityAlert(
            alert_id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
            product_id="MED-0901",
            threat_category="DUPLICATE_SCAN",
            severity="MEDIUM",
            timestamp=now - timedelta(days=2),
            reason="Routine double-scan at Rotterdam customs checkpoint within 45 seconds.",
            recommended_action="Confirm single-handler barcode rescan.",
            status="RESOLVED",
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
            reason="Verification attempted for unregistered product ID 'MED-9999' at external pharmacy.",
            recommended_action="Block item from intake and escalate to counterfeit team.",
            status="OPEN",
        )
    )

    db.commit()
