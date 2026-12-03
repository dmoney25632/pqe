import { appIcon } from "@/lib/app-icon";

// iPhone and iPad "Add to Home Screen" icon. iOS rounds the corners itself.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return appIcon(180);
}
