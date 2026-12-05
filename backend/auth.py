from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from firebase_admin import auth, firestore
from firebase_config import db
from security import require_roles
import logging


router = APIRouter(
    prefix="/api/auth",
    tags=["Authentication"]
)
logger = logging.getLogger(__name__)

# ==========================================
# REGISTRATION REQUEST MODEL
# ==========================================
class RegistrationRequest(BaseModel):
    fullName: str
    contactNumber: str = ""
    admissionNumber: str = ""
    groupNo: str = ""
    selectedRole: Literal["Software Manager", "Admin", "Member"]


# ==========================================
# FIREBASE AUTHENTICATION HELPER
# ==========================================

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
# COMPLETE ACCOUNT REGISTRATION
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
    group_no = request.groupNo.strip()
    selected_role = request.selectedRole

    if not full_name:
        raise HTTPException(
            status_code=400,
            detail="Full name is required."
        )

    # Members must provide contact, admission, and group details.
    if selected_role == "Member":
        if not contact:
            raise HTTPException(
                status_code=400,
                detail="Contact number is required."
            )

        if not admission:
            raise HTTPException(
                status_code=400,
                detail="Admission number is required."
            )

        allowed_groups = ["2", "5", "8", "11", "14", "17"]

        if group_no not in allowed_groups:
            raise HTTPException(
                status_code=400,
                detail="Please select a valid group number."
            )

    # Create the user profile in Firestore.
    user_data = {
        "uid": uid,
        "email": email,
        "fullName": full_name,
        "contactNumber": contact,
        "admissionNumber": admission,
        "role": selected_role,
        "groupNo": group_no if selected_role == "Member" else "",
        "createdAt": datetime.now(timezone.utc).isoformat()
    }

    db.collection("users").document(uid).set(user_data)

    return {
        "message": "Account registered successfully.",
        "uid": uid,
        "role": selected_role,
        "groupNo": group_no if selected_role == "Member" else ""
    }

@router.delete("/members/{uid}")
def delete_member(
    uid: str,
    current_user=Depends(
        require_roles("Software Manager", "Admin")
    )
):
    try:
        logger.info("Delete member started: %s", uid)

        user_ref = db.collection("users").document(uid)

        logger.info("Fetching member profile: %s", uid)
        target_user = user_ref.get()

        if not target_user.exists:
            raise HTTPException(
                status_code=404,
                detail="Member not found."
            )

        target_data = target_user.to_dict() or {}

        if target_data.get("role") != "Member":
            raise HTTPException(
                status_code=403,
                detail="Only members can be deleted."
            )

        logger.info("Deleting Firebase Auth user: %s", uid)
        auth.delete_user(uid)

        logger.info("Deleting Firestore profile: %s", uid)
        user_ref.delete()

        logger.info("Member deleted successfully: %s", uid)

        return {
            "message": "Member deleted successfully"
        }

    except HTTPException:
        raise

    except Exception as e:
        logger.exception("Delete member failed: %s", uid)

        raise HTTPException(
            status_code=500,
            detail=f"Member deletion failed: {str(e)}"
        )
