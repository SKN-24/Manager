
from fastapi import APIRouter, Depends, HTTPException

from firebase_config import db
from security import get_current_user, require_roles


router = APIRouter(
    prefix="/api/users",
    tags=["Users"]
)

COLLECTION = "users"


def format_user(uid, user_data):
    return {
        "uid": uid,
        "fullName": user_data.get("fullName", ""),
        "email": user_data.get("email", ""),
        "role": user_data.get("role", "")
    }


# ==========================================
# GET ALL USERS
# Software Manager and Admin only
# ==========================================

@router.get("/")
def get_users(
    current_user=Depends(
        require_roles("Software Manager", "Admin")
    )
):
    try:
        documents = db.collection(COLLECTION).stream()

        users = []

        for document in documents:
            user_data = document.to_dict() or {}

            users.append(
                format_user(document.id, user_data)
            )

        return {
            "status": "success",
            "users": users
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not fetch users: {str(error)}"
        )


# ==========================================
# GET USER BY ID
# Manager, Admin, or profile owner
# ==========================================

@router.get("/{user_id}")
def get_user(
    user_id: str,
    current_user=Depends(get_current_user)
):
    if current_user["role"] == "Member":
        if current_user["uid"] != user_id:
            raise HTTPException(
                status_code=403,
                detail="You can view only your own profile."
            )

    elif current_user["role"] not in {
        "Software Manager",
        "Admin"
    }:
        raise HTTPException(
            status_code=403,
            detail="You do not have permission to view this profile."
        )

    try:
        document = (
            db.collection(COLLECTION)
            .document(user_id)
            .get()
        )

        if not document.exists:
            raise HTTPException(
                status_code=404,
                detail="User not found"
            )

        user_data = document.to_dict() or {}

        return {
            "status": "success",
            "user": format_user(
                document.id,
                user_data
            )
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not fetch user: {str(error)}"
        )
