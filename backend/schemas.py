
from typing import Literal, Optional

from pydantic import BaseModel, Field


# ==========================================
# PROJECT SCHEMAS
# ==========================================

class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=1)
    description: str = ""
    startDate: str = ""
    deadline: str = ""
    priority: str = "Medium"
    status: str = "Planning"


class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    startDate: Optional[str] = None
    deadline: Optional[str] = None
    priority: Optional[str] = None
    status: Optional[str] = None


# ==========================================
# TASK ATTACHMENT SCHEMA
# ==========================================

class TaskAttachment(BaseModel):
    name: str
    url: str
    type: str = ""
    size: int = 0
    path: str = ""
    uploadedBy: str = ""


# ==========================================
# TASK SCHEMAS
# ==========================================

class TaskCreate(BaseModel):
    projectId: str
    groupName: str = ""

    title: str = Field(..., min_length=1)
    description: str = ""

    assignedToUid: str = ""
    assignedToName: str = ""

    priority: str = "Medium"

    status: Literal[
        "To Do",
        "In Progress",
        "Done"
    ] = "To Do"

    deadline: str = ""

    attachments: list[TaskAttachment] = Field(
        default_factory=list
    )


class TaskUpdate(BaseModel):
    projectId: Optional[str] = None
    groupName: Optional[str] = None

    title: Optional[str] = None
    description: Optional[str] = None

    assignedToUid: Optional[str] = None
    assignedToName: Optional[str] = None

    priority: Optional[str] = None

    status: Optional[
        Literal[
            "To Do",
            "In Progress",
            "Done"
        ]
    ] = None

    deadline: Optional[str] = None

    attachments: Optional[
        list[TaskAttachment]
    ] = None