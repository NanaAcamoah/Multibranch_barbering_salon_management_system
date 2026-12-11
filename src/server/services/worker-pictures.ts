import "server-only";
import { UTApi } from "uploadthing/server";

function workerPictureStorage() {
  return new UTApi({ logLevel: "None" });
}

export async function uploadWorkerPicture(file: File) {
  const signature = Buffer.from(await file.slice(0, 12).arrayBuffer());
  const matches = {
    "image/jpeg": signature.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
    "image/png": signature.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")),
    "image/webp":
      signature.toString("ascii", 0, 4) === "RIFF" && signature.toString("ascii", 8, 12) === "WEBP",
  };
  if (!Object.hasOwn(matches, file.type) || !matches[file.type as keyof typeof matches]) {
    return { error: "invalid-picture" } as const;
  }

  try {
    const api = workerPictureStorage();
    const extension = file.type.split("/")[1];
    const picture = new File([file], `profile-picture.${extension}`, { type: file.type });
    const { data } = await api.uploadFiles(picture, { acl: "public-read" });
    if (data) return { key: data.key };
  } catch {
    // Keep provider errors and credentials out of the form response.
  }
  console.error("Could not upload the worker's profile picture.");
  return { error: "upload-failed" } as const;
}

export async function getWorkerPictureUrl(key: string) {
  try {
    const { ufsUrl } = await workerPictureStorage().generateSignedURL(key, { expiresIn: "5m" });
    return ufsUrl;
  } catch {
    console.error("Could not sign the worker's profile picture URL.");
  }
}

export async function deleteWorkerPicture(key: string) {
  try {
    const { success } = await workerPictureStorage().deleteFiles(key);
    if (!success) console.error("Could not remove an unused worker profile picture.");
  } catch {
    console.error("Could not remove an unused worker profile picture.");
  }
}
