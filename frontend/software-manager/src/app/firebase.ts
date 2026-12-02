
import {
  initializeApp,
  getApp,
  getApps
} from 'firebase/app';

import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

// =====================================================
// FIREBASE CONFIGURATION
// =====================================================

const firebaseConfig = {
  apiKey: 'PASTE_YOUR_EXISTING_FIREBASE_API_KEY',
  authDomain: 'software-manager-f5820.firebaseapp.com',
  projectId: 'software-manager-f5820',
  storageBucket: 'software-manager-f5820.firebasestorage.app',
  messagingSenderId: '435899454047',
  appId: '1:435899454047:web:ace88f7540b100249481ea',
  measurementId: 'G-J9ZYMBVYRT'
};

// =====================================================
// INITIALIZE FIREBASE
// =====================================================

export const firebaseApp = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

// =====================================================
// FIREBASE SERVICES
// =====================================================

export const auth = getAuth(firebaseApp);

export const db = getFirestore(firebaseApp);

export const storage = getStorage(firebaseApp);
