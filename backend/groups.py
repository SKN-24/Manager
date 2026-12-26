import re

from fastapi import APIRouter, Depends, HTTPException
from fastapi.encoders import jsonable_encoder

from firebase_config import db
from security import get_current_user


router = APIRouter(
    prefix="/api/groups",
    tags=["Groups"]
)


TASKS_COLLECTION = "tasks"
USERS_COLLECTION = "users"
REPORTS_COLLECTION = "taskProgressReports"

ALLOWED_GROUPS = [2, 5, 8, 11, 14, 17]


def get_group_number(group_name):
    match = re.fullmatch(
        r"Group\s+(\d+)",
        str(group_name or "").strip(),
        re.IGNORECASE
    )

    return int(match.group(1)) if match else None


def get_task_data(document):
    data = document.to_dict() or {}
    data["id"] = document.id
    return data


@router.get("/dashboard")
def get_group_dashboard(
    current_user=Depends(get_current_user)
):
    try:
        role = current_user["role"]
        uid = current_user["uid"]

        if role not in ("Software Manager", "Admin", "Member"):
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to view group data."
            )

        # -------------------------------------------------
        # STEP 1: LOAD TASKS AND DETERMINE ACCESSIBLE GROUPS
        # -------------------------------------------------

        all_tasks = []

        if role in ("Software Manager", "Admin"):
            documents = db.collection(TASKS_COLLECTION).stream()

            all_tasks = [
                get_task_data(document)
                for document in documents
            ]

            accessible_group_names = {
                str(task.get("groupName") or "").strip()
                for task in all_tasks
                if task.get("groupName")
            }

        else:
            assigned_documents = (
                db.collection(TASKS_COLLECTION)
                .where("assignedToUid", "==", uid)
                .stream()
            )

            accessible_group_names = set()

            for document in assigned_documents:
                task = document.to_dict() or {}

                group_name = str(
                    task.get("groupName") or ""
                ).strip()

                if group_name:
                    accessible_group_names.add(group_name)

            # Members can access all tasks in their assigned groups.
            tasks_by_id = {}

            for group_name in accessible_group_names:
                group_documents = (
                    db.collection(TASKS_COLLECTION)
                    .where("groupName", "==", group_name)
                    .stream()
                )

                for document in group_documents:
                    task = get_task_data(document)
                    tasks_by_id[document.id] = task

            all_tasks = list(tasks_by_id.values())

        # -------------------------------------------------
        # STEP 2: DETERMINE GROUP MEMBER UIDS FROM TASKS
        # -------------------------------------------------

        member_uids = {
            task.get("assignedToUid")
            for task in all_tasks
            if task.get("assignedToUid")
        }

        # -------------------------------------------------
        # STEP 3: FETCH ONLY THE RELEVANT MEMBER PROFILES
        # -------------------------------------------------

        members = []

        for member_uid in member_uids:
            user_document = (
                db.collection(USERS_COLLECTION)
                .document(member_uid)
                .get()
            )

            if not user_document.exists:
                continue

            user_data = user_document.to_dict() or {}

            if user_data.get("role") != "Member":
                continue

            members.append({
                "uid": user_document.id,
                "fullName": user_data.get("fullName", ""),
                "email": user_data.get("email", ""),
                "role": user_data.get("role", "Member"),
                "contactNumber": user_data.get("contactNumber", ""),
                "admissionNumber": user_data.get("admissionNumber", ""),
                "groupNo": str(user_data.get("groupNo") or "")
            })

        members.sort(
            key=lambda member: member["fullName"].lower()
        )

        # -------------------------------------------------
        # STEP 4: FETCH ACCESSIBLE PROGRESS REPORTS
        # -------------------------------------------------

        reports = []

        if accessible_group_names:
            report_documents = (
                db.collection(REPORTS_COLLECTION)
                .stream()
            )

            for document in report_documents:
                report = document.to_dict() or {}

                report_group = str(
                    report.get("groupName") or ""
                ).strip()

                if report_group not in accessible_group_names:
                    continue

                report["id"] = document.id
                reports.append(report)

        reports.sort(
            key=lambda report: str(
                report.get("createdAt") or ""
            ),
            reverse=True
        )

        # -------------------------------------------------
        # STEP 5: BUILD GROUP LIST
        # -------------------------------------------------

        group_numbers = set()

        for group_name in accessible_group_names:
            group_number = get_group_number(group_name)

            if group_number is not None:
                group_numbers.add(group_number)

        if role in ("Software Manager", "Admin"):
            group_numbers.update(ALLOWED_GROUPS)

        return jsonable_encoder({
            "status": "success",
            "groups": sorted(group_numbers),
            "members": members,
            "reports": reports
        })

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not fetch group dashboard: {str(error)}"
        )