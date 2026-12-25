
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException

from firebase_config import db
from schemas import ProjectCreate, ProjectUpdate
from security import get_current_user, require_roles


router = APIRouter(
    prefix="/api/projects",
    tags=["Projects"]
)

COLLECTION = "projects"


# ==========================================
# CREATE PROJECT — Software Manager only
# ==========================================

@router.post("/")
def create_project(
    project: ProjectCreate,
    current_user=Depends(require_roles("Software Manager", "Admin"))
):
    try:
        project_data = project.model_dump()

        # Always use the authenticated user's UID.
        project_data["createdBy"] = current_user["uid"]

        now = datetime.now(timezone.utc)

        project_data["createdAt"] = now
        project_data["updatedAt"] = now

        document = db.collection(COLLECTION).document()

        document.set(project_data)

        return {
            "status": "success",
            "message": "Project created successfully",
            "id": document.id
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not create project: {str(error)}"
        )


# ==========================================
# GET ALL PROJECTS — All authenticated users
# ==========================================

@router.get("/")
def get_projects(
    current_user=Depends(get_current_user)
):
    try:
        documents = db.collection(COLLECTION).stream()

        projects = []

        for document in documents:
            project = document.to_dict() or {}
            project["id"] = document.id
            projects.append(project)

        return {
            "status": "success",
            "projects": projects
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not fetch projects: {str(error)}"
        )


# ==========================================
# GET SINGLE PROJECT — All authenticated users
# ==========================================

@router.get("/{project_id}")
def get_project(
    project_id: str,
    current_user=Depends(get_current_user)
):
    document = (
        db.collection(COLLECTION)
        .document(project_id)
        .get()
    )

    if not document.exists:
        raise HTTPException(
            status_code=404,
            detail="Project not found"
        )

    project = document.to_dict() or {}
    project["id"] = document.id

    return {
        "status": "success",
        "project": project
    }


# ==========================================
# UPDATE PROJECT — Software Manager only
# ==========================================

@router.put("/{project_id}")
def update_project(
    project_id: str,
    project: ProjectUpdate,
    current_user=Depends(require_roles("Software Manager", "Admin"))
):
    try:
        document = (
            db.collection(COLLECTION)
            .document(project_id)
        )

        if not document.get().exists:
            raise HTTPException(
                status_code=404,
                detail="Project not found"
            )

        update_data = project.model_dump(
            exclude_unset=True
        )

        if not update_data:
            raise HTTPException(
                status_code=400,
                detail="No update information provided"
            )

        # Do not allow changing the project creator.
        update_data.pop("createdBy", None)

        update_data["updatedAt"] = datetime.now(
            timezone.utc
        )

        document.update(update_data)

        return {
            "status": "success",
            "message": "Project updated successfully",
            "id": project_id
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not update project: {str(error)}"
        )


# ==========================================
# DELETE PROJECT — Software Manager only
# Also deletes related tasks.
# ==========================================

@router.delete("/{project_id}")
def delete_project(
    project_id: str,
    current_user=Depends(require_roles("Software Manager"))
):
    try:
        project_ref = (
            db.collection(COLLECTION)
            .document(project_id)
        )

        if not project_ref.get().exists:
            raise HTTPException(
                status_code=404,
                detail="Project not found"
            )

        related_tasks = (
            db.collection("tasks")
            .where("projectId", "==", project_id)
            .stream()
        )

        batch = db.batch()
        batch_count = 0
        deleted_tasks = 0

        for task in related_tasks:
            batch.delete(task.reference)
            batch_count += 1
            deleted_tasks += 1

            # Firestore batch limit is 500 operations.
            if batch_count == 400:
                batch.commit()
                batch = db.batch()
                batch_count = 0

        # Commit remaining task deletions and project deletion.
        batch.delete(project_ref)
        batch.commit()

        return {
            "status": "success",
            "message": "Project and related tasks deleted successfully",
            "id": project_id,
            "deletedTasks": deleted_tasks
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not delete project: {str(error)}"
        )
