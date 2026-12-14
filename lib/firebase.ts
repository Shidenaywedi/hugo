import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

let cached: Firestore | null = null;

function parseServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT is not set");
  let text = raw.trim();
  if (text.startsWith("'") || text.startsWith('"')) text = text.slice(1, -1);
  if (!text.startsWith("{")) {
    text = Buffer.from(text, "base64").toString("utf8");
  }
  const json = JSON.parse(text);
  if (typeof json.private_key === "string") {
    json.private_key = json.private_key.replace(/\\n/g, "\n");
  }
  return json;
}

export function db(): Firestore {
  if (cached) return cached;
  if (!getApps().length) {
    const account = parseServiceAccount();
    initializeApp({ credential: cert(account), projectId: account.project_id });
  }
  const firestore = getFirestore();
  firestore.settings({ ignoreUndefinedProperties: true });
  cached = firestore;
  return cached;
}
