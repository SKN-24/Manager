
import os
import firebase_admin
from firebase_admin import credentials, firestore

# Initialize Firebase Admin only once.
if not firebase_admin._apps:
    service_account_path = os.getenv("FIREBASE_SERVICE_ACCOUNT")

    if not service_account_path:
        raise RuntimeError(
            "FIREBASE_SERVICE_ACCOUNT environment variable is not set."
        )

    cred = credentials.Certificate(service_account_path)
    firebase_admin.initialize_app(cred)

# Export Firestore database connection.
db = firestore.client()
