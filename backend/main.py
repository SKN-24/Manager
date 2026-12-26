
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.docs import get_swagger_ui_html

from firebase_config import db

from projects import router as projects_router
from tasks import router as tasks_router
from users import router as users_router
from auth import router as auth_router
from ai import router as ai_router
from groups import router as groups_router

# ==========================================
# FASTAPI APPLICATION
# ==========================================

app = FastAPI(
    title="Software Manager API",
    description="Backend API for the Software Manager application",
    version="1.0.0",
    docs_url=None,
    redoc_url="/redoc",
    openapi_url="/openapi.json"
)


# ==========================================
# CORS CONFIGURATION
# ==========================================

default_origins = [
    "http://localhost:4200",
    "http://127.0.0.1:4200",
    "https://localhost",
    "http://localhost"
]

configured_origins = os.getenv(
    "FRONTEND_ORIGINS",
    ""
)

allowed_origins = (
    [
        origin.strip()
        for origin in configured_origins.split(",")
        if origin.strip()
    ]
    if configured_origins
    else default_origins
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


# ==========================================
# REGISTER API ROUTERS
# ==========================================

app.include_router(auth_router)
app.include_router(projects_router)
app.include_router(tasks_router)
app.include_router(users_router)
app.include_router(ai_router)
app.include_router(groups_router)

# ==========================================
# HOME ROUTE
# ==========================================

@app.get("/")
def home():
    return {
        "message": "Software Manager Backend is running!",
        "service": "Software Manager API",
        "version": "1.0.0"
    }


# ==========================================
# HEALTH CHECK
# ==========================================

@app.get("/api/health")
def health_check():
    try:
        db.collection("users").limit(1).get()

        return {
            "status": "success",
            "backend": "FastAPI",
            "database": "Connected",
            "message": "Backend and Firestore are working correctly"
        }

    except Exception as error:
        return {
            "status": "error",
            "backend": "FastAPI",
            "database": "Disconnected",
            "message": str(error)
        }


# ==========================================
# SWAGGER DOCUMENTATION
# ==========================================

@app.get("/docs", include_in_schema=False)
async def custom_swagger_ui():
    return get_swagger_ui_html(
        openapi_url=app.openapi_url,
        title=f"{app.title} - Swagger UI",
        swagger_js_url=(
            "https://cdn.jsdelivr.net/npm/"
            "swagger-ui-dist@5/swagger-ui-bundle.js"
        ),
        swagger_css_url=(
            "https://cdn.jsdelivr.net/npm/"
            "swagger-ui-dist@5/swagger-ui.css"
        )
    )