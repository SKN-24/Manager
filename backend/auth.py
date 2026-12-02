
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from firebase_admin import auth, firestore
from firebase_config import db
from security import require_roles


router = APIRouter(
    prefix="/api/auth",
    tags=["Authentication"]
)


# ==========================================
# REQUEST MODELS
# ==========================================

class InvitationCreate(BaseModel):
    email: str
    role: Literal["Software Manager", "Admin"]


class RegistrationRequest(BaseModel):
    fullName: str
    contactNumber: str = ""
    admissionNumber: str = ""
    selectedRole: Literal["Software Manager", "Admin", "Member"]
    invitationCode: Optional[str] = None


# ==========================================
# HELPERS
# ==========================================

def hash_invitation_code(code: str) -> str:
    return hashlib.sha256(
        code.encode("utf-8")
    ).hexdigest()


def normalize_datetime(value):
    if not isinstance(value, datetime):
        return None

    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)

    return value.astimezone(timezone.utc)


def get_firebase_user(authorization: Optional[str]):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Firebase authentication token required."
        )

    token = authorization.split(" ", 1)[1].strip()

    try:
        decoded = auth.verify_id_token(token)

        uid = decoded.get("uid")
        email = (decoded.get("email") or "").strip().lower()

        if not uid or not email:
            raise HTTPException(
                status_code=401,
                detail="Firebase account email is unavailable."
            )

        return uid, email

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired Firebase token."
        )


# ==========================================
# CREATE PRIVILEGED ACCOUNT INVITATION
# Software Manager only
# ==========================================

@router.post("/invitations")
def create_invitation(
    request: InvitationCreate,
    current_user=Depends(
        require_roles("Software Manager")
    )
):
    email = request.email.strip().lower()

    if not email or "@" not in email:
        raise HTTPException(
            status_code=400,
            detail="Enter a valid email address."
        )

    try:
        code = secrets.token_urlsafe(32)
        code_hash = hash_invitation_code(code)

        now = datetime.now(timezone.utc)
        expires_at = now + timedelta(days=7)

        invitation_data = {
            "email": email,
            "role": request.role,
            "createdBy": current_user["uid"],
            "createdAt": now,
            "expiresAt": expires_at,
            "used": False
        }

        db.collection("role_invitations").document(
            code_hash
        ).set(invitation_data)

        return {
            "status": "success",
            "message": "Invitation created. Share this code only with the intended person.",
            "email": email,
            "role": request.role,
            "invitationCode": code,
            "expiresAt": expires_at.isoformat()
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not create invitation: {str(error)}"
        )


# ==========================================
# COMPLETE ACCOUNT REGISTRATION
# Members can self-register.
# Admins and Software Managers need invitations.
# ==========================================

@router.post("/register")
def complete_registration(
    request: RegistrationRequest,
    authorization: Optional[str] = Header(
        default=None,
        alias="Authorization"
    )
):
    uid, email = get_firebase_user(authorization)

    full_name = request.fullName.strip()
    contact = request.contactNumber.strip()
    admission = request.admissionNumber.strip()
    selected_role = request.selectedRole

    if not full_name:
        raise HTTPException(
            status_code=400,
            detail="Full name is required."
        )

    user_ref = db.collection("users").document(uid)

    # Prevent overwriting an existing profile.
    if user_ref.get().exists:
        raise HTTPException(
            status_code=409,
            detail="A profile already exists for this account. Please log in."
        )

    role = "Member"
    invitation_ref = None

    # ======================================
    # MEMBER REGISTRATION
    # ======================================

    if selected_role == "Member":

        if request.invitationCode:
            raise HTTPException(
                status_code=400,
                detail="Members do not need an invitation code."
            )

        role = "Member"

    # ======================================
    # MANAGER / ADMIN REGISTRATION
    # ======================================

    else:

        if not request.invitationCode or not request.invitationCode.strip():
            raise HTTPException(
                status_code=403,
                detail="A valid invitation code is required for this role."
            )

        code = request.invitationCode.strip()
        code_hash = hash_invitation_code(code)

        invitation_ref = (
            db.collection("role_invitations")
            .document(code_hash)
        )

        invitation_snapshot = invitation_ref.get()

        if not invitation_snapshot.exists:
            raise HTTPException(
                status_code=403,
                detail="Invalid invitation code."
            )

        invitation = invitation_snapshot.to_dict() or {}

        if invitation.get("used"):
            raise HTTPException(
                status_code=403,
                detail="This invitation has already been used."
            )

        invited_email = (
            invitation.get("email") or ""
        ).strip().lower()

        if invited_email != email:
            raise HTTPException(
                status_code=403,
                detail="This invitation was created for a different email address."
            )

        expires_at = normalize_datetime(
            invitation.get("expiresAt")
        )

        if (
            not expires_at or
            expires_at <= datetime.now(timezone.utc)
        ):
            raise HTTPException(
                status_code=403,
                detail="This invitation has expired."
            )

        invited_role = invitation.get("role")

        if invited_role not in {
            "Software Manager",
            "Admin"
        }:
            raise HTTPException(
                status_code=403,
                detail="This invitation has an invalid role."
            )

        # Critical role verification.
        if invited_role != selected_role:
            raise HTTPException(
                status_code=403,
                detail="The selected role does not match your invitation."
            )

        role = invited_role

    # ======================================
    # PROFILE DATA
    # ======================================

    profile_data = {
        "fullName": full_name,
        "email": email,
        "role": role,
        "contactNumber": contact,
        "admissionNumber": admission,
        "createdAt": datetime.now(timezone.utc)
    }

    # ======================================
    # ATOMIC PROFILE CREATION
    # AND INVITATION CONSUMPTION
    # ======================================

    transaction = db.transaction()

    @firestore.transactional
    def save_registration(transaction):

        existing_profile = user_ref.get(
            transaction=transaction
        )

        if existing_profile.exists:
            raise HTTPException(
                status_code=409,
                detail="A profile already exists for this account."
            )

        if invitation_ref:

            current_invitation = invitation_ref.get(
                transaction=transaction
            )

            if not current_invitation.exists:
                raise HTTPException(
                    status_code=403,
                    detail="Invitation no longer exists."
                )

            current_data = current_invitation.to_dict() or {}

            current_email = (
                current_data.get("email") or ""
            ).strip().lower()

            current_role = current_data.get("role")

            current_expiry = normalize_datetime(
                current_data.get("expiresAt")
            )

            if current_data.get("used"):
                raise HTTPException(
                    status_code=403,
                    detail="This invitation has already been used."
                )

            if current_email != email:
                raise HTTPException(
                    status_code=403,
                    detail="Invitation email does not match."
                )

            if current_role != selected_role:
                raise HTTPException(
                    status_code=403,
                    detail="Invitation role does not match."
                )

            if (
                not current_expiry or
                current_expiry <= datetime.now(timezone.utc)
            ):
                raise HTTPException(
                    status_code=403,
                    detail="This invitation has expired."
                )

            transaction.update(
                invitation_ref,
                {
                    "used": True,
                    "usedBy": uid,
                    "usedAt": datetime.now(timezone.utc)
                }
            )

        transaction.set(
            user_ref,
            profile_data
        )

    try:
        save_registration(transaction)

        return {
            "status": "success",
            "message": "Account registered successfully.",
            "uid": uid,
            "email": email,
            "role": role
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Registration could not be completed: {str(error)}"
        )
