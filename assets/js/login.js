import { auth, ensureUserProfile } from "./firebase-service.js";
import { signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";

// The shared layout handles Google sign-in and navigation.
document.addEventListener("click", async event => {
  const loginBox = event.target.closest(".login-box");
  const email = loginBox?.querySelector("#email");
  const password = loginBox?.querySelector("#password");
  if (!email || !password || event.target.closest("button") !==
      loginBox.querySelector("button:not(#googleLoginBtn)")) return;

  event.preventDefault();
  if (!email.value.trim() || !password.value) {
    alert("Please enter both email and password.");
    return;
  }

  try {
    const { user } = await signInWithEmailAndPassword(auth, email.value.trim(), password.value);
    await ensureUserProfile(user);
    document.getElementById("loginModal")?.classList.add("hidden");
  } catch (error) {
    console.error("Email sign-in failed:", error);
    alert("Sign-in failed. Please try again.");
  }
});
