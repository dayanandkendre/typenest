// assets/js/firebase-service.js
import { avatar, displayText, leaderboardRow, photoUrl, sessionRow } from "./safe-render.js";
import { auth, db } from "./firebase-config.js";
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut 
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
import { 
  doc, 
  getDoc, 
  runTransaction,
  collection, 
  addDoc, 
  query, 
  orderBy, 
  limit, 
  getDocs, 
  serverTimestamp 
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

export { auth, db };
const provider = new GoogleAuthProvider();

// Google 1-Click Login
export async function loginWithGoogle() {
  try {
    const result = await signInWithPopup(auth, provider);
    const user = result.user;

    await ensureUserProfile(user);

    // Modal band kara
    const loginModal = document.getElementById("loginModal");
    if (loginModal) loginModal.classList.add("hidden");

    return user;
  } catch (error) {
    console.error("Google Sign-In Error:", error);
    alert("Sign-in failed. Please try again.");
  }
}

// Logout Function
export async function logoutUser() {
  await signOut(auth);
  window.location.reload();
}

// User state observer (Navbar updates across all pages)
export function initAuthObserver() {
  onAuthStateChanged(auth, async (user) => {
    const userNavText = document.getElementById("userNavText");
    const loginBtn = document.getElementById("loginBtn");
    const mobileLoginBtn = document.getElementById("mobileLoginBtn");
    const mobileNavUserText = document.getElementById("mobileNavUserText");

    if (user) {
      const displayName = user.displayName || user.email.split("@")[0];
      const avatarHTML = user.photoURL 
        ? `<img src="${user.photoURL}" class="w-5 h-5 rounded-full border border-indigo-300 object-cover">`
        : `<span>👤</span>`;

      // Update Desktop Navbar Button
      if (loginBtn) {
        loginBtn.innerHTML = `${avatarHTML}<span id="userNavText">${displayName}</span>`;
        loginBtn.onclick = () => window.location.href = "profile.html";
      }

      // Update Mobile Drawer Button
      if (mobileLoginBtn && mobileNavUserText) {
        mobileLoginBtn.innerHTML = `${avatarHTML}<span>${displayName}</span>`;
        mobileLoginBtn.onclick = () => window.location.href = "profile.html";
      }

      localStorage.setItem("tn_username", displayName);
      localStorage.setItem("tn_uid", user.uid);
    } else {
      localStorage.removeItem("tn_uid");
    }
  });
}

const MAX_RANKED_WPM = 300;
const MAX_PROFILE_TESTS = 1000000;

function profileName(user) {
  return user.displayName?.trim().slice(0, 120) || "Typist";
}

function profilePhoto(user) {
  const url = photoUrl(user.photoURL);
  return url.length <= 2048 ? url : "";
}

export async function ensureUserProfile(user) {
  if (auth.currentUser?.uid !== user.uid) return;
  const userRef = doc(db, "users", user.uid);
  await runTransaction(db, async transaction => {
    const profile = await transaction.get(userRef);
    if (profile.exists() || auth.currentUser?.uid !== user.uid) return;

    transaction.set(userRef, {
      uid: user.uid,
      displayName: profileName(user),
      email: user.email,
      photoURL: profilePhoto(user),
      topWpm: 0,
      avgAcc: 100,
      testsCompleted: 0,
      createdAt: serverTimestamp()
    });
  });
}

export async function saveTypingResult({
  wpm, accuracy, preset = "1 min Test", netWpm, chars, errors,
  rankingPreset = preset
}) {
  try {
    localStorage.setItem("tn_last_wpm", wpm);
    localStorage.setItem("tn_last_acc", accuracy);
  } catch {
    // Browser storage can be disabled without preventing authenticated saves.
  }

  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user || !Number.isSafeInteger(wpm) || wpm < 0 ||
      !Number.isInteger(accuracy) || accuracy < 0 || accuracy > 100) return;

  const session = { wpm, accuracy, preset, createdAt: serverTimestamp() };
  if (netWpm !== undefined || chars !== undefined || errors !== undefined) {
    if (netWpm !== wpm || !Number.isInteger(chars) || chars < 1 || chars > 100000 ||
        !Number.isInteger(errors) || errors < 0 || errors > chars) return;
    Object.assign(session, { netWpm, chars, errors });
  }

  try {
    await addDoc(collection(db, "users", user.uid, "sessions"), session);
  } catch (error) {
    console.error("Typing history save failed:", error);
    return;
  }

  try {
    await ensureUserProfile(user);
    const userRef = doc(db, "users", user.uid);
    await runTransaction(db, async transaction => {
      const profile = await transaction.get(userRef);
      if (!profile.exists() || auth.currentUser?.uid !== user.uid) return;

      const data = profile.data();
      const count = Number.isInteger(data.testsCompleted) && data.testsCompleted >= 0
        ? data.testsCompleted : 0;
      if (count >= MAX_PROFILE_TESTS) return;

      const previousAccuracy = Number.isInteger(data.avgAcc) && data.avgAcc >= 0 && data.avgAcc <= 100
        ? data.avgAcc : 100;
      const updates = {
        avgAcc: Math.round((previousAccuracy * count + accuracy) / (count + 1)),
        testsCompleted: count + 1,
        lastActive: serverTimestamp()
      };
      if (wpm <= MAX_RANKED_WPM && !(data.topWpm >= wpm)) updates.topWpm = wpm;
      transaction.update(userRef, updates);
    });
  } catch (error) {
    console.error("Typing profile update failed:", error);
  }

  if (wpm > MAX_RANKED_WPM || auth.currentUser?.uid !== user.uid) return;
  try {
    const leaderRef = doc(db, "leaderboard", user.uid);
    await runTransaction(db, async transaction => {
      const previous = await transaction.get(leaderRef);
      if (auth.currentUser?.uid !== user.uid ||
          (previous.exists() && previous.data().wpm > wpm)) return;

      transaction.set(leaderRef, {
        name: profileName(user),
        wpm,
        accuracy,
        preset: rankingPreset,
        photoURL: profilePhoto(user),
        updatedAt: serverTimestamp()
      }, { merge: true });
    });
  } catch (error) {
    console.error("Public leaderboard update failed:", error);
  }
}

// Profile Page Data Load
export async function loadUserProfile() {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      // User login nasel tar login modal open kara kiva notice dakhva
      return;
    }

    const nameDisplay = document.getElementById("profileNameDisplay");
    const nameInput = document.getElementById("usernameInput");
    const avatarEl = document.getElementById("profileBigAvatar");
    const statWpm = document.getElementById("statTopWPM");
    const statAcc = document.getElementById("statAvgAcc");
    const statCount = document.getElementById("statTestsCount");

    const userRef = doc(db, "users", user.uid);
    const snap = await getDoc(userRef);

    if (snap.exists()) {
      const data = snap.data();
      if (nameDisplay) nameDisplay.innerText = data.displayName || user.displayName;
      if (nameInput) nameInput.value = data.displayName || user.displayName;
      if (statWpm) statWpm.innerText = data.topWpm || 0;
      if (statAcc) statAcc.innerText = `${data.avgAcc || 100}%`;
      if (statCount) statCount.innerText = data.testsCompleted || 0;

      if (avatarEl) {
        const name = displayText(data.displayName, displayText(user.displayName, 'TY'));
        avatarEl.replaceChildren(avatar(data.photoURL || user.photoURL,
          'w-full h-full rounded-[14px] object-cover', name.slice(0, 2).toUpperCase()));
      }
    }

    // Sessions History Load karne
    const sessionList = document.getElementById("sessionList");
    if (sessionList) {
      const q = query(collection(db, "users", user.uid, "sessions"), orderBy("createdAt", "desc"), limit(5));
      const querySnap = await getDocs(q);

      if (!querySnap.empty) {
        sessionList.innerHTML = "";
        querySnap.forEach((docItem) => {
          sessionList.appendChild(sessionRow(docItem.data()));
        });
      }
    }
  });
}

// Global Leaderboard Fetch
export async function loadGlobalLeaderboard() {
  const tbody = document.getElementById("leaderboardRows");
  if (!tbody) return;

  try {
    const q = query(collection(db, "leaderboard"), orderBy("wpm", "desc"), limit(20));
    const snap = await getDocs(q);

    if (snap.empty) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center py-6 text-slate-500">No records found yet. Be the first one to set a record!</td></tr>`;
      return;
    }

    tbody.innerHTML = "";
    let rank = 1;
    snap.forEach((docItem) => {
      const row = docItem.data();
      const score = Number(displayText(row.wpm, "0"));
      let badge = "Practitioner";
      if (score >= 100) badge = "Grandmaster";
      else if (score >= 80) badge = "Master";
      else if (score >= 60) badge = "Professional";
      else if (score >= 40) badge = "Intermediate";

      const badgeClass = badge === 'Grandmaster' ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
        : badge === 'Master' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
        : 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40';
      tbody.appendChild(leaderboardRow(row, rank, badge, badgeClass));
      rank++;
    });
  } catch (err) {
    console.error("Leaderboard load error:", err);
  }
}