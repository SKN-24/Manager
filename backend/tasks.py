
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException

from firebase_config import db
from schemas import TaskCreate, TaskUpdate
from security import get_current_user, require_roles


router = APIRouter(
    prefix="/api/tasks",
    tags=["Tasks"]
)

COLLECTION = "tasks"


# ==========================================
# CREATE TASK — Software Manager only
# ==========================================

@router.post("/")
def create_task(
    task: TaskCreate,
    current_user=Depends(require_roles("Software Manager"))
):
    try:
        task_data = task.model_dump()

        # Always use the authenticated user's UID.
        task_data["createdBy"] = current_user["uid"]

        now = datetime.now(timezone.utc)

        task_data["createdAt"] = now
        task_data["updatedAt"] = now

        document = db.collection(COLLECTION).document()

        document.set(task_data)

        return {
            "status": "success",
            "message": "Task created successfully",
            "id": document.id
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not create task: {str(error)}"
        )



# ==========================================
# GET TASKS
# Manager and Admin: All tasks
# Member: All tasks in their assigned groups
# ==========================================

@router.get("/")
def get_tasks(
    current_user=Depends(get_current_user)
):
    try:
        role = current_user["role"]

        # Manager and Admin can see all tasks.
        if role in ("Software Manager", "Admin"):
            documents = (
                db.collection(COLLECTION)
                .stream()
            )

            tasks = []

            for document in documents:
                task = document.to_dict() or {}
                task["id"] = document.id
                tasks.append(task)

        # Members can see all tasks in their assigned groups.
        elif role == "Member":

            # STEP 1: Find tasks directly assigned to this member.
            assigned_documents = (
                db.collection(COLLECTION)
                .where(
                    "assignedToUid",
                    "==",
                    current_user["uid"]
                )
                .stream()
            )

            assigned_groups = set()

            for document in assigned_documents:
                task = document.to_dict() or {}

                group_name = (task.get("groupName") or "").strip()

                if group_name:
                    assigned_groups.add(group_name)

            # STEP 2: Fetch all tasks belonging to those groups.
            tasks_by_id = {}

            for group_name in assigned_groups:
                group_documents = (
                    db.collection(COLLECTION)
                    .where(
                        "groupName",
                        "==",
                        group_name
                    )
                    .stream()
                )

                for document in group_documents:
                    task = document.to_dict() or {}
                    task["id"] = document.id

                    tasks_by_id[document.id] = task

            tasks = list(tasks_by_id.values())

        else:
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to view tasks."
            )

        return {
            "status": "success",
            "tasks": tasks
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not fetch tasks: {str(error)}"
        )

# ==========================================
# GET SINGLE TASK
# ==========================================

@router.get("/{task_id}")
def get_task(
    task_id: str,
    current_user=Depends(get_current_user)
):
    document = (
        db.collection(COLLECTION)
        .document(task_id)
        .get()
    )

    if not document.exists:
        raise HTTPException(
            status_code=404,
            detail="Task not found"
        )

    task = document.to_dict() or {}

    if current_user["role"] == "Member":
        if task.get("assignedToUid") != current_user["uid"]:
            raise HTTPException(
                status_code=403,
                detail="You cannot access this task."
            )

    task["id"] = document.id

    return {
        "status": "success",
        "task": task
    }



# ==========================================
# UPDATE TASK
# Manager/Admin: All task fields
# Member: Own task status only
# ==========================================

@router.put("/{task_id}")
def update_task(
    task_id: str,
    task: TaskUpdate,
    current_user=Depends(get_current_user)
):
    try:
        document = (
            db.collection(COLLECTION)
            .document(task_id)
        )

        existing_document = document.get()

        if not existing_document.exists:
            raise HTTPException(
                status_code=404,
                detail="Task not found"
            )

        existing_task = existing_document.to_dict() or {}

        update_data = task.model_dump(
            exclude_unset=True
        )

        if not update_data:
            raise HTTPException(
                status_code=400,
                detail="No update information provided"
            )

        role = current_user["role"]

        # Manager and Admin can edit all task fields.
        if role in ("Software Manager", "Admin"):
            pass

        # Members can update only their own task status.
        elif role == "Member":

            if existing_task.get("assignedToUid") != current_user["uid"]:
                raise HTTPException(
                    status_code=403,
                    detail="You can update only your assigned tasks."
                )

            allowed_fields = {"status"}

            if not set(update_data).issubset(allowed_fields):
                raise HTTPException(
                    status_code=403,
                    detail="Members can update only task status."
                )

            allowed_statuses = {
                "To Do",
                "In Progress",
                "Done"
            }

            if update_data.get("status") not in allowed_statuses:
                raise HTTPException(
                    status_code=400,
                    detail="Invalid task status."
                )

        else:
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to update tasks."
            )

        update_data["updatedAt"] = datetime.now(
            timezone.utc
        )

        document.update(update_data)

        return {
            "status": "success",
            "message": "Task updated successfully",
            "id": task_id
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not update task: {str(error)}"
        )



# ==========================================
# DELETE TASK — Software Manager only
# ==========================================

@router.delete("/{task_id}")
def delete_task(
    task_id: str,
    current_user=Depends(require_roles("Software Manager"))
):
    try:
        document = (
            db.collection(COLLECTION)
            .document(task_id)
        )

        if not document.get().exists:
            raise HTTPException(
                status_code=404,
                detail="Task not found"
            )

        document.delete()

        return {
            "status": "success",
            "message": "Task deleted successfully",
            "id": task_id
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not delete task: {str(error)}"
        )
