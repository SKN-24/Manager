
import os

import firebase_admin
from firebase_admin import credentials, firestore


def initialize_firebase():

    if firebase_admin._apps:
        return firestore.client()

    service_account_path = os.getenv(
        "FIREBASE_SERVICE_ACCOUNT"
    )

    if not service_account_path:
        raise RuntimeError(
            "FIREBASE_SERVICE_ACCOUNT environment variable is missing."
        )

    if not os.path.isfile(service_account_path):
        raise RuntimeError(
            "Firebase service account JSON file was not found."
        )

    credential = credentials.Certificate(
        service_account_path
    )

    firebase_admin.initialize_app(credential)

    return firestore.client()


db = initialize_firebase()
