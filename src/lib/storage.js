// Browser localStorage wrapper. Shim matches the artifact's window.storage API
// so the rest of the app code didn't have to change.
export const storage = {
  async get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v !== null ? JSON.parse(v) : fallback;
    } catch {
      return fallback;
    }
  },
  async set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.warn('localStorage set failed:', err);
    }
  }
};