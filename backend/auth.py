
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
# SOFTWARE MANAGER ONLY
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
        # Generate secure one-time invitation code.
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
            "message": (
                "Invitation created. Share this code "
                "only with the intended person."
            ),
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
#
# ADMIN:
# Name, Email, Password
#
# SOFTWARE MANAGER:
# Name, Email, Password
#
# MEMBER:
# Name, Email, Password, Contact, Admission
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

    # Members must provide contact and admission details.
    if selected_role == "Member":

        if not contact:
            raise HTTPException(
                status_code=400,
                detail="Contact number is required."
            )

        if not admission:
            raise HTTPException(
                status_code=400,
                detail="College admission number is required."
            )

        if not contact.isdigit() or len(contact) != 10:
            raise HTTPException(
                status_code=400,
                detail="Enter a valid 10-digit contact number."
            )

    user_ref = db.collection("users").document(uid)

    # Prevent overwriting an existing profile.
    if user_ref.get().exists:
        raise HTTPException(
            status_code=409,
            detail=(
                "A profile already exists for this account. "
                "Please log in."
            )
        )

    # Assign the selected role.
    role = selected_role

    # Prepare profile data.
    profile_data = {
        "fullName": full_name,
        "email": email,
        "role": role,

        "contactNumber": (
            contact if role == "Member" else ""
        ),

        "admissionNumber": (
            admission if role == "Member" else ""
        ),

        "createdAt": datetime.now(timezone.utc)
    }

    # Save profile using a Firestore transaction.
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
            detail=(
                "Registration could not be completed: "
                f"{str(error)}"
            )
        )
