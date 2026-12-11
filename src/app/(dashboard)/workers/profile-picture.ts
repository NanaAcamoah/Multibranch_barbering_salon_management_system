export const profilePictureTypes = ["image/jpeg", "image/png", "image/webp"] as const;
const maxProfilePictureSizeMb = 5;
export const maxProfilePictureSize = maxProfilePictureSizeMb * 1024 * 1024;
export const profilePictureRequirements = `JPEG, PNG, or WebP. Maximum size ${maxProfilePictureSizeMb} MB.`;

export function getProfilePictureError(file: File): string | undefined {
  if (!file.size) return "Choose a profile picture.";
  if (file.size > maxProfilePictureSize) {
    return `Choose a picture that is ${maxProfilePictureSizeMb} MB or smaller.`;
  }
  if (!profilePictureTypes.some((type) => type === file.type)) {
    return "Choose a JPEG, PNG, or WebP picture.";
  }
}
