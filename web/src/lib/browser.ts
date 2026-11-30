/** Full-page navigation (to Google's consent screen), behind an object so tests can replace it. */
export const browser = {
  assign(url: string): void {
    window.location.assign(url);
  },
};
